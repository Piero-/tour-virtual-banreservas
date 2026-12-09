using System.Text.Json;
using System.Text.Json.Nodes;
using System.Collections.Concurrent;
using Microsoft.EntityFrameworkCore;
using TourVirtual.Api.Models;

namespace TourVirtual.Api.Data;

public static class TourWrapped
{
    private sealed record Viewer(string Browser, DateTimeOffset Seen);
    private static readonly ConcurrentDictionary<(string Category, string Publication, string Session), Viewer> Viewers = new();
    private static void PruneViewers() { var cutoff=DateTimeOffset.UtcNow.AddSeconds(-45);foreach(var item in Viewers)if(item.Value.Seen<cutoff)Viewers.TryRemove(item.Key,out _); }
    private static readonly HashSet<string> Types = ["cover", "numbers", "quiz", "ranking", "race", "reveal", "cards", "awards", "text", "story-impact", "story-photo", "story-sequence", "hole-stats", "eagles", "birdies", "aces", "pars", "doubles", "triples", "money", "finale"];
    private static readonly HashSet<string> Tones = ["forest", "gold", "cream", "clay"];

    private static string Text(JsonNode? node, int max, string fallback = "")
    {
        if (node is null) return fallback;
        if (node is not JsonValue value || !value.TryGetValue<string>(out var text) || text.Length > max)
            throw new InvalidDataException("Un texto supera el l\u00edmite permitido.");
        return text;
    }

    private static double Number(JsonNode? node, double min, double max)
    {
        if (node?.GetValueKind() != JsonValueKind.Number) throw new InvalidDataException("Hay datos num\u00e9ricos no v\u00e1lidos.");
        var number = node.Deserialize<double>();
        if (!double.IsFinite(number) || number < min || number > max)
            throw new InvalidDataException("Hay datos num\u00e9ricos no v\u00e1lidos.");
        return number;
    }

    private static bool Flag(JsonNode? node, bool fallback = true) => node is JsonValue v && v.TryGetValue<bool>(out var result) ? result : fallback;

    public static JsonObject Normalize(JsonNode? input)
    {
        if (input is not JsonObject project || project["slides"] is not JsonArray slides || slides.Count is < 1 or > 30)
            throw new InvalidDataException("Agrega entre 1 y 30 slides.");
        if (project["source"] is not JsonObject source || source["teams"] is not JsonArray teams || teams.Count > 20 || source["weeks"] is not JsonArray weeks || weeks.Count > 11)
            throw new InvalidDataException("No se pudo validar el resumen del tour.");
        var cleanTeams = new JsonArray();
        var teamIds = new HashSet<string>();
        foreach (var team in teams)
        {
            if (team is not JsonObject) throw new InvalidDataException("Hay un equipo no v\u00e1lido.");
            var id = Text(team?["id"], 80);
            if (id.Length == 0 || !teamIds.Add(id) || team?["weeks"] is not JsonArray results || results.Count > weeks.Count)
                throw new InvalidDataException("Revisa los equipos del tour.");
            var cleanResults = new JsonArray();
            foreach (var result in results)
            {
                if (result is not JsonObject) throw new InvalidDataException("Hay un resultado no v\u00e1lido.");
                var score = Text(result?["score"], 4);
                if (score.Length > 0 && score != "E" && (!int.TryParse(score, out var parsed) || parsed < -99 || parsed > 99))
                    throw new InvalidDataException("Hay un score no v\u00e1lido.");
                var cleanHoles = new JsonArray();var holeIds = new HashSet<int>();
                if (result?["holes"] is not null and not JsonArray) throw new InvalidDataException("Los hoyos no son válidos.");
                if (result?["holes"] is JsonArray holes) {
                    if (holes.Count > 18) throw new InvalidDataException("Hay demasiados hoyos en una ronda.");
                    foreach (var hole in holes) {
                        if (hole is not JsonObject) throw new InvalidDataException("Hay un hoyo no válido.");
                        var number = Number(hole["hole"],1,18);double? delta = hole["delta"] is null ? null : Number(hole["delta"],-5,9);
                        double? par = hole["par"] is null ? null : Number(hole["par"],3,6);
                        if (number != Math.Truncate(number) || delta is not null && delta != Math.Truncate(delta.Value) || par is not null && par != Math.Truncate(par.Value) || !holeIds.Add((int)number)) throw new InvalidDataException("Hay un hoyo duplicado o no válido.");
                        double? strokes = hole["strokes"] is null ? null : Number(hole["strokes"],1,12);
                        if (strokes is not null && (strokes != Math.Truncate(strokes.Value) || delta is not null && (strokes.Value-delta.Value < 3 || strokes.Value-delta.Value > 6) || delta is not null && par is not null && strokes.Value-par.Value!=delta.Value)) throw new InvalidDataException("Los golpes no coinciden con el par.");
                        cleanHoles.Add(new JsonObject{["hole"]=(int)number,["delta"]=delta,["strokes"]=strokes,["par"]=par});
                    }
                }
                cleanResults.Add(new JsonObject { ["score"] = score, ["points"] = Number(result?["points"], 0, 10000), ["holes"]=cleanHoles,
                    ["place"] = result?["place"] is null ? null : JsonValue.Create(Number(result["place"], 1, 20)), ["money"] = Number(result?["money"], 0, 1e10) });
            }
            cleanTeams.Add(new JsonObject { ["id"] = id, ["name"] = Text(team?["name"], 160), ["weeks"] = cleanResults });
        }
        var cleanWeeks = new JsonArray();
        foreach (var week in weeks) cleanWeeks.Add(Text(week, 80));
        var cleanSlides = new JsonArray();
        var ids = new HashSet<string>();
        var imageBytes = 0;
        foreach (var slide in slides)
        {
            if (slide is not JsonObject) throw new InvalidDataException("Hay un slide no v\u00e1lido.");
            var id = Text(slide?["id"], 80);var type = Text(slide?["type"], 20);var tone = Text(slide?["tone"], 20, "forest");
            if (id.Length == 0 || !ids.Add(id) || !Types.Contains(type) || !Tones.Contains(tone)) throw new InvalidDataException("Hay un slide no v\u00e1lido.");
            var options = new JsonArray();
            if (slide?["options"] is JsonArray choices) foreach (var choice in choices.Take(4)) options.Add(Text(choice, 160));
            var answer = (int)Number(slide?["answer"] ?? JsonValue.Create(0), 0, 3);
            if (type == "quiz" && (options.Count < 2 || answer >= options.Count || options.Any(option => string.IsNullOrWhiteSpace(option?.GetValue<string>()))))
                throw new InvalidDataException("Cada quiz necesita de 2 a 4 opciones y una respuesta correcta.");
            var image = Text(slide?["image"], 700000);
            if (image.Length > 0)
            {
                var prefixes = new[] { "data:image/jpeg;base64,", "data:image/png;base64,", "data:image/webp;base64," };
                var prefix = prefixes.FirstOrDefault(image.StartsWith);
                if (prefix is null) throw new InvalidDataException("Usa una imagen JPG, PNG o WebP.");
                byte[] bytes;
                try { bytes = Convert.FromBase64String(image[prefix.Length..]); } catch (FormatException) { throw new InvalidDataException("La imagen no es v\u00e1lida."); }
                var valid = prefix.Contains("jpeg") ? bytes.Length > 3 && bytes[0] == 255 && bytes[1] == 216 && bytes[2] == 255
                    : prefix.Contains("png") ? bytes.AsSpan().StartsWith(new byte[] { 137,80,78,71,13,10,26,10 })
                    : bytes.Length > 12 && System.Text.Encoding.ASCII.GetString(bytes,0,4) == "RIFF" && System.Text.Encoding.ASCII.GetString(bytes,8,4) == "WEBP";
                imageBytes += bytes.Length;
                if (!valid || imageBytes > 1_000_000) throw new InvalidDataException("Las fotos del Wrapped superan el l\u00edmite permitido.");
            }
            if (slide?["typography"] is not null and not JsonObject) throw new InvalidDataException("Los tamaños de letra no son válidos.");
            var typography = new JsonObject();
            foreach (var role in new[] { "title", "body", "kicker", "data", "teams" })
                typography[role] = Number(slide?["typography"]?[role] ?? JsonValue.Create(100), 50, 180);
            cleanSlides.Add(new JsonObject { ["id"] = id, ["type"] = type, ["tone"] = tone, ["enabled"] = Flag(slide?["enabled"]), ["typography"] = typography,
                ["kicker"] = Text(slide?["kicker"], 80), ["title"] = Text(slide?["title"], 120), ["body"] = Text(slide?["body"], 360),
                ["prizeTotal"] = slide?["prizeTotal"] is null ? null : JsonValue.Create(Number(slide["prizeTotal"],0,1e10)),
                ["revealText"] = Text(slide?["revealText"], 200), ["options"] = options, ["answer"] = answer, ["image"] = image });
        }
        return new JsonObject { ["title"] = Text(project["title"], 100, "Tour Hoyo 20 Wrapped"), ["sourceId"] = Text(project["sourceId"], 80),
            ["source"] = new JsonObject { ["name"] = Text(source["name"], 100), ["category"] = Text(source["category"], 80), ["transferredTotal"] = source["transferredTotal"] is null ? null : JsonValue.Create(Number(source["transferredTotal"],0,1e10)), ["weeks"] = cleanWeeks, ["teams"] = cleanTeams }, ["slides"] = cleanSlides };
    }

    public static void Map(WebApplication app)
    {
        var group = app.MapGroup("/api/wrapped/{category}");
        group.AddEndpointFilter(async (context, next) =>
        {
            var category = context.HttpContext.Request.RouteValues["category"]?.ToString();
            if (category is not ("A" or "C")) return Results.NotFound();
            context.HttpContext.Response.Headers.CacheControl = "no-store";
            try { return await next(context); }
            catch (InvalidDataException error) { return Results.BadRequest(new { error = error.Message }); }
            catch (JsonException) { return Results.BadRequest(new { error = "No se pudo leer el borrador." }); }
        });
        group.MapGet("/draft", async (string category, HttpContext http, AppDbContext db) =>
        {
            if (await UserAuth.Current(http, db) is null) return Results.Unauthorized();
            var row = await db.AppStates.AsNoTracking().SingleOrDefaultAsync(r => r.Key == "wrapped-draft:" + category);
            return Results.Json(row is null ? new JsonObject { ["revision"] = "", ["project"] = null } : JsonNode.Parse(row.Json));
        });
        group.MapPut("/draft", async (string category, HttpContext http, AppDbContext db) =>
        {
            if (await UserAuth.Current(http, db) is null) return Results.Unauthorized();
            var body = await ReadBody(http);
            var project = Normalize(body["project"]);
            var key = "wrapped-draft:" + category;
            var row = await db.AppStates.AsNoTracking().SingleOrDefaultAsync(r => r.Key == key);
            var prior = row is null ? new JsonObject { ["revision"] = "" } : JsonNode.Parse(row.Json)!.AsObject();
            if (Text(body["revision"], 80) != Text(prior["revision"], 80)) return Results.Conflict(new { error = "El borrador cambi\u00f3 en otra sesi\u00f3n. Recarga antes de guardar." });
            var revision = Guid.NewGuid().ToString("N");
            var saved = new JsonObject { ["revision"] = revision, ["project"] = project, ["publishedId"] = prior["publishedId"]?.DeepClone() };
            var json = saved.ToJsonString();
            var updatedAt = DateTimeOffset.UtcNow;
            if (row is null)
            {
                db.AppStates.Add(new AppStateRecord { Key = key, Json = json });
                try { await db.SaveChangesAsync(); } catch (DbUpdateException) { return Results.Conflict(new { error = "Otro editor cre\u00f3 el borrador. Recarga antes de guardar." }); }
            }
            else if (await db.AppStates.Where(r => r.Id == row.Id && r.Json == row.Json).ExecuteUpdateAsync(set => set.SetProperty(r => r.Json, json).SetProperty(r => r.UpdatedAt, updatedAt)) == 0)
                return Results.Conflict(new { error = "El borrador cambi\u00f3. Recarga antes de guardar." });
            return Results.Json(saved);
        });
        group.MapPost("/publish", async (string category, HttpContext http, AppDbContext db) =>
        {
            if (await UserAuth.Current(http, db) is null) return Results.Unauthorized();
            var body = await ReadBody(http);
            await using var transaction = await db.Database.BeginTransactionAsync();
            var draft = await db.AppStates.AsNoTracking().SingleOrDefaultAsync(r => r.Key == "wrapped-draft:" + category);
            if (draft is null) return Results.BadRequest(new { error = "Guarda el borrador primero." });
            var document = JsonNode.Parse(draft.Json)!.AsObject();
            if (Text(body["revision"],80) != Text(document["revision"],80)) return Results.Conflict(new { error = "El borrador cambi\u00f3 antes de publicar." });
            var project = Normalize(document["project"]);
            if (!project["slides"]!.AsArray().Any(slide => Flag(slide?["enabled"]))) return Results.BadRequest(new { error = "Activa al menos un slide." });
            var id = document["publishedId"]?.GetValue<string>() ?? Guid.NewGuid().ToString("N");
            var live = await db.AppStates.SingleOrDefaultAsync(r => r.Key == "wrapped-live:" + category);
            var publicProject = project.DeepClone().AsObject();
            publicProject["slides"] = new JsonArray(project["slides"]!.AsArray().Where(slide => Flag(slide?["enabled"])).Select(slide => slide!.DeepClone()).ToArray());
            var json = new JsonObject { ["id"] = id, ["publishedAt"] = DateTimeOffset.UtcNow.ToString("O"), ["project"] = publicProject }.ToJsonString();
            if (live is null) db.AppStates.Add(new AppStateRecord { Key = "wrapped-live:" + category, Json = json });
            else { live.Json = json; live.UpdatedAt = DateTimeOffset.UtcNow; }
            document["publishedId"] = id;
            var updatedDraft = document.ToJsonString();
            if (await db.AppStates.Where(r => r.Id == draft.Id && r.Json == draft.Json).ExecuteUpdateAsync(set => set.SetProperty(r => r.Json, updatedDraft)) == 0)
                return Results.Conflict(new { error = "El borrador cambi\u00f3 antes de publicar." });
            await db.SaveChangesAsync();await transaction.CommitAsync();
            return Results.Ok(new { id });
        });
        group.MapDelete("/publish", async (string category, HttpContext http, AppDbContext db) =>
        {
            if (await UserAuth.Current(http, db) is null) return Results.Unauthorized();
            await using var transaction = await db.Database.BeginTransactionAsync();
            await db.AppStates.Where(r => r.Key == "wrapped-live:" + category).ExecuteDeleteAsync();
            var draft = await db.AppStates.AsNoTracking().SingleOrDefaultAsync(r => r.Key == "wrapped-draft:" + category);
            if (draft is not null)
            {
                var doc = JsonNode.Parse(draft.Json)!;doc["publishedId"] = null;var json = doc.ToJsonString();
                if (await db.AppStates.Where(r => r.Id == draft.Id && r.Json == draft.Json).ExecuteUpdateAsync(set => set.SetProperty(r => r.Json, json)) == 0)
                    return Results.Conflict(new { error = "El borrador cambi\u00f3. Intenta de nuevo." });
            }
            await transaction.CommitAsync();return Results.NoContent();
        });
        group.MapGet("/view/{id?}", async (string category, string? id, AppDbContext db) =>
        {
            var row = await db.AppStates.AsNoTracking().SingleOrDefaultAsync(r => r.Key == "wrapped-live:" + category);
            var doc = row is null ? null : JsonNode.Parse(row.Json);
            return doc is null || id is not null && doc["id"]?.GetValue<string>() != id ? Results.NotFound() : Results.Json(doc);
        });
        group.MapPost("/view/{id}/presence", async (string category, string id, HttpContext http, AppDbContext db) =>
        {
            var body=await ReadBody(http);
            var session=Text(body["sessionId"],36);var browser=Text(body["viewerId"],36);
            if(!Guid.TryParse(session,out _)||!Guid.TryParse(browser,out _))return Results.BadRequest();
            PruneViewers();var key=(category,id,session);
            if(!Flag(body["active"])) { Viewers.TryRemove(key,out _);return Results.NoContent(); }
            var row=await db.AppStates.AsNoTracking().SingleOrDefaultAsync(r=>r.Key=="wrapped-live:"+category);
            if(row is null||JsonNode.Parse(row.Json)?["id"]?.GetValue<string>()!=id)return Results.NotFound();
            Viewers[key]=new Viewer(browser,DateTimeOffset.UtcNow);
            return Results.NoContent();
        });
        group.MapGet("/audience", async (string category, HttpContext http, AppDbContext db) =>
        {
            if(await UserAuth.Current(http,db) is null)return Results.Unauthorized();
            PruneViewers();
            var row=await db.AppStates.AsNoTracking().SingleOrDefaultAsync(r=>r.Key=="wrapped-live:"+category);
            var id=row is null?null:JsonNode.Parse(row.Json)?["id"]?.GetValue<string>();
            var count=id is null?0:Viewers.Where(item=>item.Key.Category==category&&item.Key.Publication==id).Select(item=>item.Value.Browser).Distinct().Count();
            return Results.Ok(new { count });
        });
    }

    private static async Task<JsonObject> ReadBody(HttpContext http)
    {
        using var stream = new MemoryStream();var buffer = new byte[81920];int count;
        while ((count = await http.Request.Body.ReadAsync(buffer, http.RequestAborted)) > 0)
        {
            if (stream.Length + count > 2_000_000) throw new InvalidDataException("El Wrapped supera el tama\u00f1o permitido.");
            await stream.WriteAsync(buffer.AsMemory(0,count),http.RequestAborted);
        }
        return JsonNode.Parse(stream.ToArray()) as JsonObject ?? throw new InvalidDataException("El borrador no es v\u00e1lido.");
    }
}
