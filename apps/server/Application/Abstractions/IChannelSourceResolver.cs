using Domain.Entities;

namespace Application.Abstractions;

public interface IChannelSourceResolver
{
    Task<string> ResolveAsync(Content channel, CancellationToken cancellationToken = default);
}
