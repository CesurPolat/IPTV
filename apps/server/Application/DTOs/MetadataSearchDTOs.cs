namespace IPTVAPI.Application.DTOs;

public sealed record MetadataSearchItem(
    int Id, string MediaType, string Title, string OriginalTitle, string Overview,
    string? PosterUrl, string? BackdropUrl, string? ReleaseYear, double VoteAverage, int VoteCount);

public sealed record MetadataSearchResponse(string Query, bool Configured, IReadOnlyList<MetadataSearchItem> Items);

public sealed record MetadataDetail(
    int Id, string MediaType, string Title, string OriginalTitle, string Overview,
    string? PosterUrl, string? BackdropUrl, string? ReleaseYear, double VoteAverage, int VoteCount,
    string? ImdbId, string? ImdbUrl, string? Tagline, string? Status, int? RuntimeMinutes,
    int? NumberOfSeasons, int? NumberOfEpisodes, IReadOnlyList<string> Genres);
