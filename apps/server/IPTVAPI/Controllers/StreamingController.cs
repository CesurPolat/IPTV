using Application.Abstractions;
using IPTVAPI.Application.Abstractions;
using IPTVAPI.Application.DTOs;
using Microsoft.AspNetCore.Mvc;
using System.Diagnostics;
using Infrastructure.Services.Streaming;

namespace IPTVAPI.Controllers
{
    [ApiController]
    [Route("[controller]/[action]")]
    public class StreamingController : ControllerBase
    {
        private readonly IStreamingService _dizipalService;
        private readonly IStreamingService _roketdiziService;
        private readonly IShortizleResolver _shortizle;
        private readonly IShortizlePlayback _shortizlePlayback;
        private readonly ILogger<StreamingController> _logger;

        public StreamingController(
            [FromKeyedServices("Dizipal")] IStreamingService dizipalService, 
            [FromKeyedServices("Roketdizi")] IStreamingService roketdiziService,
            IShortizleResolver shortizle,
            IShortizlePlayback shortizlePlayback,
            ILogger<StreamingController> logger)
        {
            _dizipalService = dizipalService;
            _roketdiziService = roketdiziService;
            _shortizle = shortizle;
            _shortizlePlayback = shortizlePlayback;
            _logger = logger;
        }

        [HttpGet]
        [ShortizleErrors]
        public async Task<IActionResult> GetMediaUrl(string url)
        {
            // Query binding already decodes the URL once. A second decode corrupts signed URLs.
            var decodedUrl = url;
            var movieParts = url.Split(':', 2);
            if (movieParts is [("dizipal-movie" or "roketdizi-movie"), var slug])
            {
                if (!IsProviderSlug(slug)) return BadRequest();
                var movieProvider = movieParts[0] == "roketdizi-movie" ? _roketdiziService : _dizipalService;
                decodedUrl = await movieProvider.GetMoviePageUrl(slug);
            }
            if (!Uri.TryCreate(decodedUrl, UriKind.Absolute, out var uri) || uri.Scheme is not ("https" or "http"))
                throw new ShortizleException(400, "invalid_url", "Geçerli bir bölüm adresi gerekiyor.");
            if (uri.Host.Equals("shortizle.com", StringComparison.OrdinalIgnoreCase))
            {
                var id = await _shortizle.ResolveAsync(uri, HttpContext.RequestAborted);
                var file = await _shortizlePlayback.GetPlaybackFileAsync(id, 0, HttpContext.RequestAborted);
                Response.Headers.CacheControl = "no-store";
                return Content($"{ShortizleController.PlaybackBase(Request)}/Streaming/Shortizle/{id}/{file}", "text/plain");
            }
            
            // URL'e göre hangi servisin kullanılacağına karar ver
            var isRoketdizi = uri.Host.Contains("roketdizi", StringComparison.OrdinalIgnoreCase);
            var provider = isRoketdizi ? "roketdizi" : "dizipal";
            var service = isRoketdizi ? _roketdiziService : _dizipalService;
            var start = Stopwatch.GetTimestamp();
            var outcome = "success";
            try
            {
                var mediaUrl = await service.GetMediaUrl(decodedUrl);
                if (string.IsNullOrWhiteSpace(mediaUrl) && !HttpContext.RequestAborted.IsCancellationRequested)
                {
                    outcome = "failure";
                    _logger.LogWarning("Playback source resolution returned no URL for {Provider} after {ElapsedMs} ms",
                        provider, Stopwatch.GetElapsedTime(start).TotalMilliseconds);
                }
                return Ok(mediaUrl);
            }
            catch (Exception error)
            {
                outcome = "failure";
                if (!HttpContext.RequestAborted.IsCancellationRequested)
                    _logger.LogWarning("Playback source resolution failed for {Provider} with {ErrorType} after {ElapsedMs} ms",
                        provider, error.GetType().Name, Stopwatch.GetElapsedTime(start).TotalMilliseconds);
                throw;
            }
            finally
            {
                if (!HttpContext.RequestAborted.IsCancellationRequested)
                    StreamingMetrics.SourceResolutionDuration.Record(Stopwatch.GetElapsedTime(start).TotalMilliseconds,
                        new("outcome", outcome), new("provider", provider));
            }
        }

        [HttpGet]
        public async Task<IActionResult> Search(string searchTerm)
        {
            // Her iki servisten paralel olarak arama yap
            var roketdiziTask = _roketdiziService.SearchContent(searchTerm);
            var dizipalTask = _dizipalService.SearchContent(searchTerm);

            await Task.WhenAll(dizipalTask, roketdiziTask);

            var dizipalResults = dizipalTask.Result;
            var roketdiziResults = roketdiziTask.Result;

            // Tüm sonuçları birleştir
            var allRawResults = new List<StreamingRawResult>();
            allRawResults.AddRange(roketdiziResults);
            allRawResults.AddRange(dizipalResults);

            // IMDB ID'ye göre grupla
            var groupedResults = allRawResults
                .Where(r => !string.IsNullOrEmpty(r.ImdbId))
                .GroupBy(r => r.ImdbId)
                .Select(group =>
                {
                    var first = group.First();
                    return new StreamingSearchResult
                    {
                        ImdbId = first.ImdbId,
                        ImdbPoint = first.ImdbPoint,
                        Type = first.Type,
                        Name = first.Name,
                        AlternativeName = first.AlternativeName,
                        ReleaseYear = first.ReleaseYear,
                        Language = first.Language,
                        Categories = first.Categories,
                        PosterUrl = first.PosterUrl,
                        BackUrl = first.BackUrl,
                        FaceUrl = first.FaceUrl,
                        LogoUrl = first.LogoUrl,
                        SquareUrl = first.SquareUrl,
                        ProviderResults = group.Select(r => new ProviderResult
                        {
                            Id = r.Id,
                            Provider = r.Provider,
                            Slug = r.Slug
                        }).ToList()
                    };
                })
                .ToList();

            // IMDB ID'si olmayan sonuçları da ekle (ayrı ayrı)
            var noImdbResults = allRawResults
                .Where(r => string.IsNullOrEmpty(r.ImdbId))
                .Select(r => new StreamingSearchResult
                {
                    ImdbId = r.ImdbId,
                    ImdbPoint = r.ImdbPoint,
                    Type = r.Type,
                    Name = r.Name,
                    AlternativeName = r.AlternativeName,
                    ReleaseYear = r.ReleaseYear,
                    Language = r.Language,
                    Categories = r.Categories,
                    PosterUrl = r.PosterUrl,
                    BackUrl = r.BackUrl,
                    FaceUrl = r.FaceUrl,
                    LogoUrl = r.LogoUrl,
                    SquareUrl = r.SquareUrl,
                    ProviderResults = new List<ProviderResult>
                    {
                        new ProviderResult
                        {
                            Id = r.Id,
                            Provider = r.Provider,
                            Slug = r.Slug
                        }
                    }
                })
                .ToList();

            groupedResults.AddRange(noImdbResults);

            return Ok(groupedResults);
        }

        [HttpGet]
        public async Task<IActionResult> GetSeriesDetail(string seriesId)
        {
            const string roketdiziPrefix = "roketdizi-series:";
            if (seriesId.StartsWith(roketdiziPrefix, StringComparison.Ordinal))
            {
                var slug = seriesId[roketdiziPrefix.Length..];
                if (!IsProviderSlug(slug)) return BadRequest();
                return Ok(await _roketdiziService.GetSeriesDetail($"dizi/{slug}"));
            }

            var decodedId = System.Web.HttpUtility.UrlDecode(seriesId);
            return Ok(await _dizipalService.GetSeriesDetail(decodedId));
        }

        private static bool IsProviderSlug(string slug) =>
            slug is { Length: > 0 and <= 250 } && slug.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_');
    }
}
