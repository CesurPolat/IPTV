using Application.Abstractions;
using Application.Repositories;
using Application.Services;
using Domain.Entities;
using Domain.Enums;
using Microsoft.VisualStudio.TestTools.UnitTesting;
using MongoDB.Bson;

namespace Shortizle.Tests;

[TestClass]
public class IPTVServiceTests
{
    private static readonly Content Trt = new()
    {
        Id = ObjectId.GenerateNewId(), ChannelId = "trt", Name = "TRT 1", Poster = "poster",
        Category = Category.TVChannel, AdsRegex = "pattern"
    };

    private static readonly Content Atv = new()
    {
        Id = ObjectId.GenerateNewId(), ChannelId = "atv", Name = "ATV", Category = Category.TVChannel
    };

    [TestMethod]
    public async Task FullListPreservesChannelOrderAndPublicFields()
    {
        var resolver = new Resolver();
        var service = new IPTVService(new Repository(), resolver);
        var channels = (await service.GetChannelsAsync()).ToArray();

        CollectionAssert.AreEqual(new[] { "trt", "atv" }, resolver.ChannelIds.ToArray());
        var first = channels[0];
        Assert.AreEqual(Trt.Id.ToString(), first.Id);
        Assert.AreEqual(Trt.ChannelId, first.ChannelId);
        Assert.AreEqual(Trt.Name, first.Name);
        Assert.AreEqual(Trt.Poster, first.Poster);
        Assert.AreEqual(Trt.AdsRegex, first.AdsRegex);
        Assert.AreEqual(Trt.Category, first.Category);
        Assert.AreEqual("https://example.invalid/trt.m3u8", first.Source);
    }

    [TestMethod]
    public async Task RefreshResolvesOnlyTheRequestedChannelAndSkipsUnknownIds()
    {
        using var cancellation = new CancellationTokenSource();
        var resolver = new Resolver();
        var service = new IPTVService(new Repository(), resolver);

        Assert.IsNull(await service.RefreshChannelSourceAsync("missing"));
        Assert.AreEqual("https://example.invalid/atv.m3u8",
            await service.RefreshChannelSourceAsync("ATV", cancellation.Token));
        CollectionAssert.AreEqual(new[] { "atv" }, resolver.ChannelIds.ToArray());
        Assert.AreEqual(cancellation.Token, resolver.LastCancellation);
    }

    private sealed class Repository : IContentRepository
    {
        public Task<List<Content>> GetAllContentAsync() => Task.FromResult(new List<Content> { Trt, Atv });
    }

    private sealed class Resolver : IChannelSourceResolver
    {
        public List<string> ChannelIds { get; } = [];
        public CancellationToken LastCancellation { get; private set; }

        public Task<string> ResolveAsync(Content channel, CancellationToken cancellationToken)
        {
            ChannelIds.Add(channel.ChannelId);
            LastCancellation = cancellationToken;
            return Task.FromResult($"https://example.invalid/{channel.ChannelId}.m3u8");
        }
    }
}
