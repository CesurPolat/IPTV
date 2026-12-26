using IPTVAPI.Application.DTOs;

namespace Application.Abstractions;

public interface IMetadataCatalogService
{
    bool IsConfigured { get; }
    Task<MetadataSearchResponse> SearchAsync(string query, CancellationToken ct);
    Task<MetadataDetail?> GetDetailAsync(string mediaType, int id, CancellationToken ct);
}
