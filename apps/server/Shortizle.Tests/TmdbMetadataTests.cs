using System.Net;
using System.Text;
using Infrastructure.Services.Metadata;
using IPTVAPI.Controllers;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Microsoft.VisualStudio.TestTools.UnitTesting;

namespace Shortizle.Tests;

[TestClass]
public sealed class TmdbMetadataTests
{
    [TestMethod]
    public async Task SearchFiltersPeopleMapsMovieAndTvAndCachesResults()
    {
        using var cache = new MemoryCache(new MemoryCacheOptions());
        using var handler = new StubHandler(request =>
        {
            Assert.AreEqual("/3/search/multi", request.RequestUri!.AbsolutePath);
            StringAssert.Contains(request.RequestUri.Query, "query=Uzay%20%26%20Dizi");
            StringAssert.Contains(request.RequestUri.Query, "language=tr-TR");
            StringAssert.Contains(request.RequestUri.Query, "include_adult=false");
            StringAssert.Contains(request.RequestUri.Query, "page=1");
            Assert.DoesNotContain("api_key", request.RequestUri.Query);
            Assert.AreEqual("Bearer sample-token", request.Headers.Authorization?.ToString());
            return Json("""
                {"results":[
                  {"media_type":"person","id":1,"name":"Oyuncu"},
                  {"media_type":"movie","id":2,"title":"Uzay","original_title":"Space","overview":"Film",
                   "release_date":"2020-02-25","poster_path":"/movie.jpg","backdrop_path":"/wide.jpg","vote_average":8.4,"vote_count":27},
                  {"media_type":"tv","id":3,"name":"Dizi","original_name":"Series","first_air_date":"2023-05-07","poster_path":null}
                ]}
                """);
        });
        var service = CreateService(cache, handler, token: "sample-token", apiKey: "unused");

        var result = await service.SearchAsync("Uzay & Dizi", default);
        CollectionAssert.AreEqual(new[] { "movie", "tv" }, result.Items.Select(item => item.MediaType).ToArray());
        var movie = result.Items[0];
        Assert.AreEqual("Uzay", movie.Title);
        Assert.AreEqual("Space", movie.OriginalTitle);
        Assert.AreEqual("2020", movie.ReleaseYear);
        Assert.AreEqual(8.4, movie.VoteAverage);
        Assert.AreEqual(27, movie.VoteCount);
        Assert.AreEqual("https://image.tmdb.org/t/p/w342/movie.jpg", movie.PosterUrl);
        Assert.AreEqual("https://image.tmdb.org/t/p/w780/wide.jpg", movie.BackdropUrl);
        Assert.AreEqual("Dizi", result.Items[1].Title);
        Assert.AreEqual("Series", result.Items[1].OriginalTitle);
        Assert.AreEqual("2023", result.Items[1].ReleaseYear);
        Assert.IsNull(result.Items[1].PosterUrl);
        Assert.IsTrue(result.Configured);
        CollectionAssert.AreEqual(result.Items.ToArray(), (await service.SearchAsync("Uzay & Dizi", default)).Items.ToArray());
        Assert.AreEqual(1, handler.Calls);
    }

    [TestMethod]
    public async Task DetailUsesApiKeyFallbackAndMapsExternalIdsGenresAndRuntime()
    {
        using var cache = new MemoryCache(new MemoryCacheOptions());
        using var handler = new StubHandler(request =>
        {
            StringAssert.Contains(request.RequestUri!.Query, "append_to_response=external_ids");
            StringAssert.Contains(request.RequestUri.Query, "api_key=sample%2Bkey");
            StringAssert.Contains(request.RequestUri.Query, "language=en-US");
            Assert.IsNull(request.Headers.Authorization);
            return request.RequestUri.AbsolutePath switch
            {
                "/3/tv/31" => Json("""
                    {"id":31,"name":"Dizi","first_air_date":"2025-01-01","external_ids":{"imdb_id":"tt123"},
                     "genres":[{"name":"Dram"},{"name":"Bilim Kurgu"}],"episode_run_time":[45,50],
                     "number_of_seasons":2,"number_of_episodes":16}
                    """),
                "/3/movie/41" => Json("""{"id":41,"title":"Film","runtime":104,"external_ids":{"imdb_id":null}}"""),
                _ => new HttpResponseMessage(HttpStatusCode.NotFound)
            };
        });
        var service = CreateService(cache, handler, apiKey: "sample+key", language: "en-US");

        var tv = await service.GetDetailAsync("tv", 31, default);
        Assert.IsNotNull(tv);
        Assert.AreEqual("tt123", tv.ImdbId);
        Assert.AreEqual("https://www.imdb.com/title/tt123/", tv.ImdbUrl);
        CollectionAssert.AreEqual(new[] { "Dram", "Bilim Kurgu" }, tv.Genres.ToArray());
        Assert.AreEqual(2, tv.NumberOfSeasons);
        Assert.AreEqual(16, tv.NumberOfEpisodes);
        Assert.AreEqual(45, tv.RuntimeMinutes);
        Assert.AreSame(tv, await service.GetDetailAsync("tv", 31, default));
        var movie = await service.GetDetailAsync("movie", 41, default);
        Assert.IsNotNull(movie);
        Assert.AreEqual(104, movie.RuntimeMinutes);
        Assert.IsNull(await service.GetDetailAsync("movie", 43, default));
        Assert.AreEqual(3, handler.Calls);
    }

    [TestMethod]
    public async Task UnconfiguredServiceSkipsHttp()
    {
        using var cache = new MemoryCache(new MemoryCacheOptions());
        using var handler = new StubHandler(_ => throw new InvalidOperationException());
        var service = CreateService(cache, handler, token: " ");

        var result = await service.SearchAsync("dizi", default);
        Assert.AreEqual("dizi", result.Query);
        Assert.IsFalse(result.Configured);
        Assert.IsEmpty(result.Items);
        Assert.IsNull(await service.GetDetailAsync("tv", 123, default));
        Assert.AreEqual(0, handler.Calls);
    }

    [TestMethod]
    public async Task ControllerValidatesDetailsAndReportsMissingConfiguration()
    {
        using var cache = new MemoryCache(new MemoryCacheOptions());
        using var handler = new StubHandler(_ => throw new InvalidOperationException());
        var controller = new MetadataController(CreateService(cache, handler))
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };

        Assert.IsInstanceOfType<BadRequestResult>(await controller.Detail("person", 1));
        Assert.IsInstanceOfType<BadRequestResult>(await controller.Detail("movie", 0));
        var result = (ObjectResult)await controller.Detail("tv", 1);
        Assert.AreEqual(503, result.StatusCode);
        Assert.AreEqual(0, handler.Calls);
    }

    private static TmdbMetadataService CreateService(MemoryCache cache, StubHandler handler,
        string? token = null, string? apiKey = null, string? language = null)
    {
        var config = new ConfigurationManager
        {
            ["Tmdb:ReadAccessToken"] = token,
            ["Tmdb:ApiKey"] = apiKey,
            ["Tmdb:Language"] = language
        };
        return new TmdbMetadataService(handler, cache, config);
    }

    private static HttpResponseMessage Json(string payload) => new(HttpStatusCode.OK)
    {
        Content = new StringContent(payload, Encoding.UTF8, "application/json")
    };

    private sealed class StubHandler(Func<HttpRequestMessage, HttpResponseMessage> respond) : HttpMessageHandler, IHttpClientFactory
    {
        public int Calls { get; private set; }

        public HttpClient CreateClient(string name)
        {
            Assert.AreEqual("tmdb", name);
            return new HttpClient(this, disposeHandler: false) { BaseAddress = new Uri("https://api.themoviedb.org/3/") };
        }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Calls++;
            return Task.FromResult(respond(request));
        }
    }
}
