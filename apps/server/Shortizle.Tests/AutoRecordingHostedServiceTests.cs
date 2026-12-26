using System.Collections.Concurrent;
using System.Diagnostics.Metrics;
using System.Net;
using Application.Abstractions;
using Application.DTOs;
using Domain.Enums;
using IPTVAPI.Application.Abstractions;
using IPTVAPI.Services;
using IPTVAPI.Infrastructure.Services.Streaming;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.VisualStudio.TestTools.UnitTesting;

namespace Shortizle.Tests;

[TestClass]
public class AutoRecordingHostedServiceTests
{
    [TestMethod]
    public async Task CountsSegmentHttpFailuresButDoesNotCountCancellation()
    {
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        var failure = new TaskCompletionSource<string?>(TaskCreationOptions.RunContinuationsAsynchronously);
        var failures = 0L;
        using var listener = new MeterListener();
        listener.InstrumentPublished = (instrument, active) =>
        {
            if (instrument.Meter.Name == "IPTV.Streaming" && instrument.Name == "iptv.recording.segment.failures")
                active.EnableMeasurementEvents(instrument);
        };
        listener.SetMeasurementEventCallback<long>((_, count, tags, _) =>
        {
            Interlocked.Add(ref failures, count);
            foreach (var tag in tags)
                if (tag.Key == "stage") failure.TrySetResult((string?)tag.Value);
        });
        listener.Start();

        using var requests = new SegmentRequests();
        using var client = new HttpClient(requests);
        var storage = new RecordingStorage();
        storage.FinishFlush.SetResult();
        var recorder = new HlsDownloaderService(NullLogger<HlsDownloaderService>.Instance, storage,
            sourceRefreshResolver: null, httpClient: client, channelId: "channel-a");
        await recorder.StartAsync("https://example.invalid/channel.m3u8", "ChannelA", deadline.Token);
        Assert.AreEqual("download", await failure.Task.WaitAsync(deadline.Token));
        await requests.SecondSegmentStarted.Task.WaitAsync(deadline.Token);
        await recorder.StopAsync(deadline.Token);
        await recorder.Completion.WaitAsync(deadline.Token);
        Assert.AreEqual(1L, failures);
    }

    private sealed class SegmentRequests : HttpMessageHandler
    {
        public TaskCompletionSource SecondSegmentStarted { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            if (request.RequestUri!.AbsolutePath == "/channel.m3u8")
                return new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new StringContent("#EXTM3U\n#EXTINF:5,\nfirst.ts\n#EXTINF:5,\nsecond.ts")
                };
            if (request.RequestUri.AbsolutePath == "/first.ts")
                return new HttpResponseMessage(HttpStatusCode.Forbidden);
            SecondSegmentStarted.TrySetResult();
            await Task.Delay(Timeout.InfiniteTimeSpan, cancellationToken);
            throw new InvalidOperationException("Expected the recording request to be canceled.");
        }
    }

    [TestMethod]
    public async Task StopsBothChannelsAndWaitsForOneFinalFlushPerChannel()
    {
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        var apiReady = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var channels = new Channels();
        using var services = new ServiceCollection().AddSingleton<IIPTVService>(channels).BuildServiceProvider();
        using var requests = new RecordingRequests();
        var storage = new RecordingStorage();
        using var service = new AutoRecordingHostedService(apiReady.Task, new ConfigurationBuilder().Build(),
            services.GetRequiredService<IServiceScopeFactory>(), requests, storage,
            NullLoggerFactory.Instance, NullLogger<AutoRecordingHostedService>.Instance);

        await service.StartAsync(deadline.Token);
        Assert.IsFalse(channels.Requested);
        apiReady.SetResult();
        await requests.BothStarted.Task.WaitAsync(deadline.Token);

        var shutdown = service.StopAsync(deadline.Token);
        try
        {
            await storage.BothFlushing.Task.WaitAsync(deadline.Token);
            Assert.IsFalse(shutdown.IsCompleted);
            CollectionAssert.AreEquivalent(new[] { "ChannelA", "ChannelB" }, storage.Flushed.ToArray());
        }
        finally
        {
            storage.FinishFlush.SetResult();
            await shutdown.WaitAsync(deadline.Token);
        }
        CollectionAssert.AreEquivalent(new[] { "ChannelA", "ChannelB" }, storage.Flushed.ToArray());
    }

    private sealed class Channels : IIPTVService
    {
        public bool Requested { get; private set; }

        public Task<IEnumerable<ContentDTO>> GetChannelsAsync()
        {
            Requested = true;
            IEnumerable<ContentDTO> items = [
                new() { Name = "ChannelA", Category = Category.TVChannel, Source = "https://example.invalid/a.m3u8" },
                new() { Name = "ChannelB", Category = Category.TVChannel, Source = "https://example.invalid/b.m3u8" }
            ];
            return Task.FromResult(items);
        }

        public Task<string?> RefreshChannelSourceAsync(string channelId, CancellationToken cancellationToken) =>
            throw new InvalidOperationException("No source refresh is expected during this test.");
    }

    private sealed class RecordingRequests : HttpMessageHandler, IHttpClientFactory
    {
        private int _started;
        public TaskCompletionSource BothStarted { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public HttpClient CreateClient(string name) => new(this, disposeHandler: false);

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            if (Interlocked.Increment(ref _started) == 2)
                BothStarted.TrySetResult();
            await Task.Delay(Timeout.InfiniteTimeSpan, cancellationToken);
            throw new InvalidOperationException("Expected the recording request to be canceled.");
        }
    }

    private sealed class RecordingStorage : IHlsRecordingStorageService
    {
        private int _flushCount;
        public ConcurrentBag<string> Flushed { get; } = new();
        public TaskCompletionSource BothFlushing { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public TaskCompletionSource FinishFlush { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public Task<string> InitializeSessionAsync(string sessionName, CancellationToken ct) => Task.FromResult(sessionName);

        public Task FlushSessionAsync(string sessionName, CancellationToken ct)
        {
            Flushed.Add(sessionName);
            if (Interlocked.Increment(ref _flushCount) == 2)
                BothFlushing.TrySetResult();
            return FinishFlush.Task.WaitAsync(ct);
        }

        public Task SaveSegmentAsync(string sessionName, string segmentFileName, Stream content, CancellationToken ct) => throw new NotSupportedException();
        public Task<IReadOnlyList<RecordingSegmentInfo>> ListSegmentsAsync(string sessionName, CancellationToken ct) => throw new NotSupportedException();
        public Task<IReadOnlyList<RecordingSegmentInfo>> ListUploadedSegmentsAsync(string sessionName, CancellationToken ct) => throw new NotSupportedException();
        public Task<IReadOnlyList<RecordingPlaylistSegmentInfo>> ListUploadedPlaylistSegmentsAsync(string sessionName, CancellationToken ct) => throw new NotSupportedException();
        public Task<IReadOnlyList<RecordingSegmentInfo>> ListLiveSegmentsAsync(string sessionName, CancellationToken ct) => throw new NotSupportedException();
        public Task<RecordingSegmentReadResult?> OpenSegmentReadAsync(string sessionName, string fileName, long? rangeStart, long? rangeEnd, CancellationToken ct) => throw new NotSupportedException();
        public Task<int> CleanupOldSegmentsAsync(TimeSpan maxRecordAge, CancellationToken ct) => throw new NotSupportedException();
    }
}
