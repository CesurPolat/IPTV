using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using Application.Abstractions;
using IPTVAPI.Application.DTOs;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;

namespace Infrastructure.Services.Metadata;

public sealed class TmdbMetadataService(
    IHttpClientFactory httpClientFactory, IMemoryCache cache, IConfiguration configuration) : IMetadataCatalogService
{
    public const string HttpClientName = "tmdb";
    private readonly string? _token = configuration["Tmdb:ReadAccessToken"]?.Trim();
    private readonly string? _apiKey = configuration["Tmdb:ApiKey"]?.Trim();
    private readonly string _language = configuration["Tmdb:Language"]?.Trim() is { Length: > 0 } language
        ? language : "tr-TR";

    public bool IsConfigured => !string.IsNullOrEmpty(_token) || !string.IsNullOrEmpty(_apiKey);

    public async Task<MetadataSearchResponse> SearchAsync(string query, CancellationToken ct)
    {
        if (!IsConfigured) return new(query, false, []);

        var key = ("tmdb-search", _language, query);
        if (!cache.TryGetValue(key, out IReadOnlyList<MetadataSearchItem>? items) || items is null)
        {
            using var client = httpClientFactory.CreateClient(HttpClientName);
            using var request = CreateRequest($"search/multi?query={Uri.EscapeDataString(query)}&include_adult=false&page=1");
            using var response = await client.SendAsync(request, ct);
            using var document = await ReadJsonAsync(response, ct);
            var results = new List<MetadataSearchItem>();
            foreach (var result in document.RootElement.GetProperty("results").EnumerateArray())
            {
                var mediaType = ReadString(result, "media_type");
                if (mediaType is "movie" or "tv")
                    results.Add(MapItem(result, mediaType));
            }

            items = results.AsReadOnly();
            cache.Set(key, items, TimeSpan.FromMinutes(10));
        }

        return new(query, true, items);
    }

    public async Task<MetadataDetail?> GetDetailAsync(string mediaType, int id, CancellationToken ct)
    {
        if (!IsConfigured || mediaType is not ("movie" or "tv") || id <= 0) return null;

        var key = ("tmdb-detail", _language, mediaType, id);
        if (cache.TryGetValue(key, out MetadataDetail? cached)) return cached;

        using var client = httpClientFactory.CreateClient(HttpClientName);
        using var request = CreateRequest($"{mediaType}/{id}?append_to_response=external_ids");
        using var response = await client.SendAsync(request, ct);
        if (response.StatusCode == HttpStatusCode.NotFound) return null;

        using var document = await ReadJsonAsync(response, ct);
        var root = document.RootElement;
        var item = MapItem(root, mediaType);
        var imdbId = root.TryGetProperty("external_ids", out var externalIds) &&
            externalIds.ValueKind == JsonValueKind.Object ? ReadString(externalIds, "imdb_id") : null;
        if (imdbId is not { Length: > 2 } || !imdbId.StartsWith("tt", StringComparison.Ordinal) ||
            !imdbId[2..].All(char.IsAsciiDigit))
            imdbId = null;

        var runtime = ReadInt(root, "runtime");
        if (mediaType == "tv" && root.TryGetProperty("episode_run_time", out var runtimes) &&
            runtimes.ValueKind == JsonValueKind.Array && runtimes.GetArrayLength() > 0)
            runtime = runtimes[0].GetInt32();

        var genres = root.TryGetProperty("genres", out var genreList) && genreList.ValueKind == JsonValueKind.Array
            ? genreList.EnumerateArray().Select(genre => ReadString(genre, "name")).OfType<string>().ToArray()
            : [];

        var detail = new MetadataDetail(item.Id, item.MediaType, item.Title, item.OriginalTitle, item.Overview,
            item.PosterUrl, item.BackdropUrl, item.ReleaseYear, item.VoteAverage, item.VoteCount, imdbId,
            imdbId is null ? null : $"https://www.imdb.com/title/{imdbId}/",
            ReadString(root, "tagline"), ReadString(root, "status"), runtime,
            ReadInt(root, "number_of_seasons"), ReadInt(root, "number_of_episodes"), Array.AsReadOnly(genres));
        return cache.Set(key, detail, TimeSpan.FromMinutes(30));
    }

    private HttpRequestMessage CreateRequest(string path)
    {
        path += $"&language={Uri.EscapeDataString(_language)}";
        if (string.IsNullOrEmpty(_token))
            return new(HttpMethod.Get, $"{path}&api_key={Uri.EscapeDataString(_apiKey!)}");

        var request = new HttpRequestMessage(HttpMethod.Get, path);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _token);
        return request;
    }

    private static async Task<JsonDocument> ReadJsonAsync(HttpResponseMessage response, CancellationToken ct)
    {
        response.EnsureSuccessStatusCode();
        await using var stream = await response.Content.ReadAsStreamAsync(ct);
        return await JsonDocument.ParseAsync(stream, cancellationToken: ct);
    }

    private static MetadataSearchItem MapItem(JsonElement item, string mediaType)
    {
        var isMovie = mediaType == "movie";
        var title = ReadString(item, isMovie ? "title" : "name") ?? "";
        var date = ReadString(item, isMovie ? "release_date" : "first_air_date");
        var year = date is { Length: >= 4 } && date[..4].All(char.IsAsciiDigit) ? date[..4] : null;

        return new(item.GetProperty("id").GetInt32(), mediaType, title,
            ReadString(item, isMovie ? "original_title" : "original_name") ?? title,
            ReadString(item, "overview") ?? "", ImageUrl(item, "poster_path", "w342"),
            ImageUrl(item, "backdrop_path", "w780"), year,
            item.TryGetProperty("vote_average", out var vote) && vote.ValueKind == JsonValueKind.Number
                ? vote.GetDouble() : 0,
            ReadInt(item, "vote_count") ?? 0);
    }

    private static string? ReadString(JsonElement element, string name) =>
        element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    private static int? ReadInt(JsonElement element, string name) =>
        element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number ? value.GetInt32() : null;

    private static string? ImageUrl(JsonElement element, string name, string size) =>
        ReadString(element, name) is { Length: > 0 } path ? $"https://image.tmdb.org/t/p/{size}{path}" : null;
}
