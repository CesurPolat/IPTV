using Application.Abstractions;
using IPTVAPI.Application.DTOs;
using Microsoft.AspNetCore.Mvc;

namespace IPTVAPI.Controllers;

[ApiController]
[Route("[controller]/[action]")]
public sealed class MetadataController(IMetadataCatalogService metadata) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Search(string? q)
    {
        if (string.IsNullOrWhiteSpace(q) || q.Trim().Length < 2)
            return Ok(new MetadataSearchResponse(q ?? "", metadata.IsConfigured, []));

        return Ok(await metadata.SearchAsync(q.Trim(), HttpContext.RequestAborted));
    }

    [HttpGet]
    public async Task<IActionResult> Detail(string? mediaType, int id)
    {
        if (mediaType is not ("movie" or "tv") || id <= 0)
            return BadRequest();

        if (!metadata.IsConfigured)
            return StatusCode(503, new { detail = "TMDB yapılandırılmamış." });

        var detail = await metadata.GetDetailAsync(mediaType, id, HttpContext.RequestAborted);
        return detail is null ? NotFound() : Ok(detail);
    }
}
