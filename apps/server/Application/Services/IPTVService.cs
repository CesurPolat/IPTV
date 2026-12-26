using Application.Abstractions;
using Application.DTOs;
using Application.Repositories;

namespace Application.Services;

public sealed class IPTVService(IContentRepository repository, IChannelSourceResolver sourceResolver) : IIPTVService
{
    public async Task<IEnumerable<ContentDTO>> GetChannelsAsync()
    {
        var contents = await repository.GetAllContentAsync();
        if (contents == null || contents.Count == 0)
            throw new InvalidOperationException("No content found");

        var channels = new List<ContentDTO>(contents.Count);
        foreach (var content in contents)
        {
            var source = await sourceResolver.ResolveAsync(content);
            channels.Add(new ContentDTO
            {
                Id = content.Id.ToString(),
                Name = content.Name,
                ChannelId = content.ChannelId,
                Poster = content.Poster,
                Source = source,
                Category = content.Category,
                AdsRegex = content.AdsRegex
            });
        }
        return channels;
    }

    public async Task<string?> RefreshChannelSourceAsync(string channelId, CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        if (string.IsNullOrWhiteSpace(channelId))
            return null;

        var contents = await repository.GetAllContentAsync().WaitAsync(cancellationToken);
        var channel = contents.Find(content => string.Equals(content.ChannelId, channelId, StringComparison.OrdinalIgnoreCase));
        return channel is null ? null : await sourceResolver.ResolveAsync(channel, cancellationToken);
    }
}
