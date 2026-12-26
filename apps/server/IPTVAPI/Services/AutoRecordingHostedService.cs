using System.Collections.Concurrent;
using Application.Abstractions;
using Application.DTOs;
using Domain.Enums;
using IPTVAPI.Application.Abstractions;
using IPTVAPI.Infrastructure.Services.Streaming;

namespace IPTVAPI.Services;

public sealed class AutoRecordingHostedService(
    Task apiReady,
    IConfiguration configuration,
    IServiceScopeFactory scopes,
    IHttpClientFactory httpClients,
    IHlsRecordingStorageService storage,
    ILoggerFactory loggerFactory,
    ILogger<AutoRecordingHostedService> logger) : BackgroundService
{
    public const string HttpClientName = "IPTV.Recording";
    private readonly ConcurrentDictionary<ContentDTO, byte> _activeChannels = new();

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (configuration.GetValue<bool?>("Recording:Enabled") == false)
        {
            logger.LogInformation("Recording is disabled by configuration (Recording:Enabled=false). Skipping startup auto recording.");
            return;
        }

        try
        {
            await apiReady.WaitAsync(stoppingToken);
            var channels = await LoadChannelsAsync();
            var onlyTrt1 = configuration.GetValue<bool>("Recording:Startup:OnlyTrt1");
            var recordings = channels
                .Where(channel => channel.Category == Category.TVChannel)
                .Where(channel => Uri.TryCreate(channel.Source, UriKind.Absolute, out _))
                .Where(channel => !onlyTrt1 || NormalizeChannelName(channel.Name).Contains("TRT1", StringComparison.Ordinal))
                .Select(channel => RecordChannelAsync(channel, stoppingToken));
            await Task.WhenAll(recordings);
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "IPTV auto recording failed.");
        }
    }

    public override async Task StopAsync(CancellationToken cancellationToken)
    {
        await base.StopAsync(cancellationToken);
        if (cancellationToken.IsCancellationRequested && !_activeChannels.IsEmpty)
        {
            logger.LogWarning("Shutdown timed out while waiting for recordings: {Channels}",
                string.Join(", ", _activeChannels.Keys.Select(channel => channel.Name)));
        }
    }

    private async Task RecordChannelAsync(ContentDTO channel, CancellationToken stoppingToken)
    {
        if (stoppingToken.IsCancellationRequested)
            return;

        _activeChannels.TryAdd(channel, 0);
        try
        {
            using var client = httpClients.CreateClient(HttpClientName);
            var recorder = new HlsDownloaderService(loggerFactory.CreateLogger<HlsDownloaderService>(),
                storage, (_, cancellationToken) => RefreshSourceAsync(channel.ChannelId, cancellationToken), client, channel.ChannelId);
            await recorder.StartAsync(channel.Source, channel.Name, stoppingToken);
            logger.LogInformation("Auto recording started for {ChannelName}", channel.Name);
            await recorder.Completion;
            if (!stoppingToken.IsCancellationRequested)
                logger.LogWarning("Auto recording ended before shutdown for {ChannelName}", channel.Name);
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Auto recording failed for {ChannelName}", channel.Name);
        }
        finally
        {
            _activeChannels.TryRemove(channel, out _);
        }
    }

    private async Task<ContentDTO[]> LoadChannelsAsync()
    {
        using var scope = scopes.CreateScope();
        var service = scope.ServiceProvider.GetRequiredService<IIPTVService>();
        return (await service.GetChannelsAsync()).ToArray();
    }

    private async Task<string?> RefreshSourceAsync(string channelId, CancellationToken cancellationToken)
    {
        using var scope = scopes.CreateScope();
        var service = scope.ServiceProvider.GetRequiredService<IIPTVService>();
        return await service.RefreshChannelSourceAsync(channelId, cancellationToken);
    }

    private static string NormalizeChannelName(string? name) =>
        (name ?? string.Empty).ToUpperInvariant()
            .Replace(" ", string.Empty)
            .Replace("-", string.Empty)
            .Replace("_", string.Empty);
}
