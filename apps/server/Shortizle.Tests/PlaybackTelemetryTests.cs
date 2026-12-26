using System.Diagnostics.Metrics;
using Application.Abstractions;
using IPTVAPI.Application.Abstractions;
using IPTVAPI.Application.DTOs;
using IPTVAPI.Controllers;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.VisualStudio.TestTools.UnitTesting;

namespace Shortizle.Tests;

[TestClass]
public class PlaybackTelemetryTests
{
    [TestMethod]
    public async Task MeasuresBothLegacyProvidersAndProxyUpstreamFailure()
    {
        var sources = new List<string>();
        var proxyOutcomes = new List<string>();
        using var listener = new MeterListener();
        listener.InstrumentPublished = (instrument, active) =>
        {
            if (instrument.Meter.Name == "IPTV.Streaming")
                active.EnableMeasurementEvents(instrument);
        };
        listener.SetMeasurementEventCallback<double>((instrument, _, tags, _) =>
        {
            foreach (var tag in tags)
            {
                if (instrument.Name == "iptv.playback.source.resolve.duration" && tag.Key == "provider")
                    sources.Add((string)tag.Value!);
                if (instrument.Name == "iptv.proxy.request.duration" && tag.Key == "outcome")
                    proxyOutcomes.Add((string)tag.Value!);
            }
        });
        listener.Start();

        var legacy = new LegacySource();
        var controller = new StreamingController(legacy, legacy, null!, null!, NullLogger<StreamingController>.Instance)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };
        Assert.IsInstanceOfType<OkObjectResult>(await controller.GetMediaUrl("https://dizipal.example.invalid/episode"));
        Assert.IsInstanceOfType<OkObjectResult>(await controller.GetMediaUrl("https://roketdizi.example.invalid/episode"));
        CollectionAssert.AreEqual(new[] { "dizipal", "roketdizi" }, sources.ToArray());

        await using var upstream = WebApplication.CreateBuilder().Build();
        upstream.Urls.Add("http://127.0.0.1:0");
        upstream.MapGet("/segment", () => Results.StatusCode(502));
        await upstream.StartAsync();
        var proxy = new ProxyController(NullLogger<ProxyController>.Instance)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };
        proxy.Request.Method = "GET";
        var response = (ObjectResult)await proxy.GetAllAsync(upstream.Urls.Single() + "/segment");
        Assert.AreEqual(502, response.StatusCode);
        CollectionAssert.AreEqual(new[] { "failure" }, proxyOutcomes.ToArray());
    }

    [TestMethod]
    public void AcceptsKnownPlaybackEventsAndRejectsUnboundedInput()
    {
        var endpoint = new PlaybackTelemetryController(NullLogger<PlaybackTelemetryController>.Instance);
        Assert.IsInstanceOfType<NoContentResult>(endpoint.Report(new("tv", "frame", 1200, null)));
        Assert.IsInstanceOfType<NoContentResult>(endpoint.Report(new("series", "error", null, 3)));
        Assert.IsInstanceOfType<BadRequestResult>(endpoint.Report(new("arbitrary-tag", "frame", 1200, null)));
        Assert.IsInstanceOfType<BadRequestResult>(endpoint.Report(new("tv", "frame", -1, null)));
    }

    [TestMethod]
    public async Task PlaybackRoutesMatchedTitlesToTheirProvider()
    {
        var dizipal = new LegacySource("dizipal");
        var roketdizi = new LegacySource("roketdizi");
        var controller = new StreamingController(dizipal, roketdizi, null!, null!, NullLogger<StreamingController>.Instance)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };
        var movie = (OkObjectResult)await controller.GetMediaUrl("roketdizi-movie:the-call");
        Assert.AreEqual("https://roketdizi.example.invalid/media", movie.Value);
        Assert.AreEqual("https://roketdizi.example.invalid/film/the-call", roketdizi.LastMediaPage);
        Assert.IsNull(dizipal.LastMediaPage);
        var series = (OkObjectResult)await controller.GetSeriesDetail("roketdizi-series:golge");
        Assert.AreEqual("dizi/golge", ((StreamingSeriesDetail)series.Value!).Name);
        Assert.IsInstanceOfType<BadRequestResult>(await controller.GetMediaUrl("dizipal-movie:../other"));
        Assert.IsInstanceOfType<BadRequestResult>(await controller.GetSeriesDetail("roketdizi-series:../other"));
    }

    private sealed class LegacySource(string provider = "legacy") : IStreamingService
    {
        public string? LastMediaPage { get; private set; }

        public Task<string> GetMediaUrl(string url)
        {
            LastMediaPage = url;
            return Task.FromResult($"https://{provider}.example.invalid/media");
        }

        public Task<string> GetMoviePageUrl(string slug) => Task.FromResult($"https://{provider}.example.invalid/film/{slug}");
        public Task<List<StreamingRawResult>> SearchContent(string searchTerm) => throw new NotSupportedException();
        public Task<StreamingSeriesDetail?> GetSeriesDetail(string seriesId) =>
            Task.FromResult<StreamingSeriesDetail?>(new StreamingSeriesDetail { Name = seriesId });
    }
}
