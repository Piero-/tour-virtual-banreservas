using System.Collections.Concurrent;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using TourVirtual.Api.Data;
using TourVirtual.Api.Models;

var builder = WebApplication.CreateBuilder(args);
var activeViewers = new ConcurrentDictionary<string, DateTimeOffset>();
var viewerNames = new ConcurrentDictionary<string, string>();
var viewerTimeout = TimeSpan.FromSeconds(35);

var port = Environment.GetEnvironmentVariable("PORT");
if (!string.IsNullOrWhiteSpace(port))
{
    builder.WebHost.UseUrls($"http://0.0.0.0:{port}");
}

var connectionString = ResolveConnectionString(builder.Configuration);
builder.Services.AddHttpClient("scorecard-vision");
builder.Services.AddSingleton<ScorecardVision>();

builder.Services.AddDbContext<AppDbContext>(options =>
{
    if (IsPostgresConnectionString(connectionString))
    {
        options.UseNpgsql(connectionString);
    }
    else
    {
        options.UseSqlite(connectionString);
    }
});
builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
    {
        var allowedOrigins = ResolveAllowedOrigins(builder.Configuration);

        policy.AllowAnyHeader()
            .AllowAnyMethod();

        if (allowedOrigins.Length > 0)
        {
            policy.SetIsOriginAllowed(origin => IsAllowedOrigin(origin, allowedOrigins));
        }
        else
        {
            policy.AllowAnyOrigin();
        }
    });
});

var app = builder.Build();

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    db.Database.EnsureCreated();
    UserAuth.Seed(db).GetAwaiter().GetResult();
}

app.UseCors();
app.UseDefaultFiles();
app.UseStaticFiles();
TourWrapped.Map(app);

app.MapGet("/api/state", async (AppDbContext db) =>
{
    var record = await db.AppStates.AsNoTracking().FirstOrDefaultAsync(item => item.Key == "default");
    return Results.Text(record?.Json ?? "null", "application/json");
});

app.MapPost("/api/auth/login", async (JsonElement payload, AppDbContext db) =>
{
    var password = payload.TryGetProperty("password", out var passwordProperty)
        ? passwordProperty.GetString()
        : null;

    var username = payload.TryGetProperty("username", out var usernameProperty)
        ? usernameProperty.GetString()?.Trim().ToLowerInvariant() ?? "" : "";
    var user = await UserAuth.Find(db, username);
    if (user is null || password is null || !UserAuth.Verify(user, password))
    {
        return Results.Unauthorized();
    }

    var token = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32))
        .Replace("+", "-", StringComparison.Ordinal)
        .Replace("/", "_", StringComparison.Ordinal)
        .TrimEnd('=');

    db.AppStates.Add(new AppStateRecord { Key = SessionKey(token), Json = JsonSerializer.Serialize(new UserSession(user.Username, user.Version)) });
    await db.SaveChangesAsync();
    return Results.Ok(new { token, username = user.Username, canManageUsers = user.Username == "piero" });
});

app.MapGet("/api/auth/session", async (HttpContext context, AppDbContext db) =>
{
    context.Response.Headers.CacheControl = "no-store";
    var user = await UserAuth.Current(context, db);
    return user is null ? Results.Unauthorized() : Results.Ok(new { username = user.Username, canManageUsers = user.Username == "piero", rouletteEnabled = await RouletteEnabled(db) });
});

app.MapPut("/api/roulette-access", async ([Microsoft.AspNetCore.Mvc.FromBody] bool enabled, HttpContext context, AppDbContext db) =>
{
    var user = await UserAuth.Current(context, db);
    if (user is null) return Results.Unauthorized();
    if (user.Username != "piero") return Results.StatusCode(403);
    await SavePreference(db, "roulette-access", enabled ? "true" : "false");
    return Results.NoContent();
});

app.MapGet("/api/section-order", async (HttpContext context, AppDbContext db) =>
{
    context.Response.Headers.CacheControl = "no-store";
    var user = await UserAuth.Current(context, db);
    if (user is null) return Results.Unauthorized();
    var row = await db.AppStates.AsNoTracking().FirstOrDefaultAsync(item => item.Key == "section-order:" + user.Username);
    return Results.Text(row?.Json ?? "null", "application/json");
});

app.MapGet("/api/scorecard-aliases", async (string category, string? season, HttpContext context, AppDbContext db) =>
{
    context.Response.Headers.CacheControl = "no-store";
    var user = await UserAuth.Current(context, db);
    if (user is null) return Results.Unauthorized();
    if (season is null && user.Username != "piero") return Results.StatusCode(403);
    var scope = await ScorecardAliases.Open(db, category, season);
    if (scope is null) return Results.Conflict();
    return Results.Ok(new { aliases = scope.Entries, revision = scope.Revision, season = scope.Season,
        teams = season is null ? scope.Teams : null });
});

app.MapPost("/api/scorecard-vision", async (HttpContext context, AppDbContext db, ScorecardVision vision) =>
{
    context.Response.Headers.CacheControl = "no-store";
    var user = await UserAuth.Current(context, db);
    if (user is null) return Results.Unauthorized();
    if (!vision.Enabled) return Results.Json(new { error = "Visi\u00f3n no est\u00e1 configurada; se usar\u00e1 el OCR local." }, statusCode: 503);
    const int maxBytes = 8 * 1024 * 1024;
    var contentType = context.Request.ContentType;
    if (contentType is not ("image/jpeg" or "image/png") || context.Request.ContentLength is not > 0 || context.Request.ContentLength > maxBytes)
        return Results.BadRequest(new { error = "La foto preparada debe ser PNG o JPG, de hasta 8 MB." });
    using var image = new MemoryStream();
    var buffer = new byte[81920];
    int count;
    while ((count = await context.Request.Body.ReadAsync(buffer, context.RequestAborted)) > 0)
    {
        if (image.Length + count > maxBytes) return Results.StatusCode(413);
        await image.WriteAsync(buffer.AsMemory(0, count), context.RequestAborted);
    }
    var bytes = image.ToArray();
    var validImage = contentType == "image/png"
        ? bytes.AsSpan().StartsWith(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 })
        : bytes.Length >= 4 && bytes[0] == 255 && bytes[1] == 216 && bytes[2] == 255;
    if (!validImage) return Results.BadRequest(new { error = "El contenido de la foto no coincide con su formato." });
    if (!vision.Allow(user.Username)) return Results.Json(new { error = "L\u00edmite de 60 fotos por hora alcanzado; se usar\u00e1 el OCR local." }, statusCode: 429);
    try { return Results.Ok(await vision.Read(bytes, context.RequestAborted, contentType)); }
    catch (OperationCanceledException) { return Results.Json(new { error = "Visi\u00f3n tard\u00f3 demasiado; se usar\u00e1 el OCR local." }, statusCode: 504); }
    catch (VisionRequestException exception)
    {
        return Results.Json(new { error = exception.UserMessage(), providerStatus = (int?)exception.StatusCode,
            code = exception.ProviderCode, parameter = exception.Parameter }, statusCode: 502);
    }
    catch (HttpRequestException exception)
    {
        var error = exception.StatusCode is System.Net.HttpStatusCode.Unauthorized or System.Net.HttpStatusCode.Forbidden
            ? "Revisa la llave y los permisos de Responses en Render. Se usar\u00e1 el OCR local."
            : exception.StatusCode == System.Net.HttpStatusCode.TooManyRequests
                ? "OpenAI no tiene cuota disponible. Revisa cr\u00e9ditos y l\u00edmites. Se usar\u00e1 el OCR local."
                : "No se pudo conectar con OpenAI; se usar\u00e1 el OCR local.";
        return Results.Json(new { error }, statusCode: 502);
    }
    catch (Exception exception) when (exception is JsonException or InvalidDataException)
    { return Results.Json(new { error = "La respuesta de visi\u00f3n no fue v\u00e1lida; se usar\u00e1 el OCR local." }, statusCode: 502); }
});

app.MapMethods("/api/scorecard-aliases", new[] { "POST", "PUT" },
    async (string category, string season, ScorecardAliasUpdate update, HttpContext context, AppDbContext db) =>
{
    var user = await UserAuth.Current(context, db);
    if (user is null) return Results.Unauthorized();
    var replace = HttpMethods.IsPut(context.Request.Method);
    if (replace && user.Username != "piero") return Results.StatusCode(403);
    var scope = await ScorecardAliases.Open(db, category, season);
    if (scope is null || (replace && update.Revision != scope.Revision)) return Results.Conflict();
    var entries = scope.Prepare(update.Aliases, replace, user.Username);
    if (entries is null) return Results.BadRequest();
    if (await scope.Save(db, entries)) return Results.NoContent();
    return Results.Conflict();
});

app.MapPut("/api/section-order", async (string[] order, HttpContext context, AppDbContext db) =>
{
    var user = await UserAuth.Current(context, db);
    if (user is null) return Results.Unauthorized();
    if (order.Length != 3 || !new HashSet<string>(order).SetEquals(new[] { "results", "payments", "history" }))
        return Results.BadRequest();
    await SavePreference(db, "section-order:" + user.Username, JsonSerializer.Serialize(order));
    return Results.NoContent();
});

static Task<bool> RouletteEnabled(AppDbContext db) =>
    db.AppStates.AnyAsync(item => item.Key == "roulette-access" && item.Json == "true");

static async Task SavePreference(AppDbContext db, string key, string json)
{
    var row = await db.AppStates.FirstOrDefaultAsync(item => item.Key == key);
    if (row is null)
    {
        row = new AppStateRecord { Key = key };
        db.AppStates.Add(row);
    }
    row.Json = json;
    row.UpdatedAt = DateTimeOffset.UtcNow;
    await db.SaveChangesAsync();
}

app.MapGet("/api/users", async (HttpContext context, AppDbContext db) =>
{
    var user = await UserAuth.Current(context, db);
    if (user is null) return Results.Unauthorized();
    if (user.Username != "piero") return Results.StatusCode(403);
    return Results.Ok(UserAuth.Usernames.Select(username => new { username }));
});

app.MapPut("/api/users/{username}/password", async (string username, JsonElement payload, HttpContext context, AppDbContext db) =>
{
    var current = await UserAuth.Current(context, db);
    if (current is null) return Results.Unauthorized();
    if (current.Username != "piero") return Results.StatusCode(403);
    if (!UserAuth.Usernames.Contains(username)) return Results.NotFound();
    var password = payload.TryGetProperty("password", out var property) ? property.GetString() : null;
    if (string.IsNullOrWhiteSpace(password) || password.Length < 4 || password.Length > 100)
        return Results.BadRequest(new { error = "Usa entre 4 y 100 caracteres." });
    var row = await db.AppStates.FirstAsync(row => row.Key == "user:" + username);
    row.Json = JsonSerializer.Serialize(UserAuth.WithPassword(username, password));
    row.UpdatedAt = DateTimeOffset.UtcNow;
    await db.SaveChangesAsync();
    foreach (var viewer in viewerNames.Where(item => item.Value == username)) viewerNames.TryRemove(viewer.Key, out _);
    return Results.NoContent();
});

app.MapPost("/api/auth/logout", async (HttpContext context, AppDbContext db) =>
{
    var key = SessionKey(AdminToken(context));
    var session = await db.AppStates.FirstOrDefaultAsync(item => item.Key == key);
    if (session is not null)
    {
        db.AppStates.Remove(session);
        await db.SaveChangesAsync();
    }
    return Results.NoContent();
});

app.MapPut("/api/state", async (JsonElement payload, AppDbContext db, HttpContext httpContext) =>
{
    var user = await UserAuth.Current(httpContext, db);
    if (user is null)
    {
        return Results.Unauthorized();
    }

    var json = payload.GetRawText();
    var record = await db.AppStates.FirstOrDefaultAsync(item => item.Key == "default");
    PaymentAudit.Record(db, record?.Json, json, user.Username);

    if (record is null)
    {
        record = new AppStateRecord { Key = "default", Json = json };
        db.AppStates.Add(record);
    }
    else
    {
        record.Json = json;
        record.UpdatedAt = DateTimeOffset.UtcNow;
    }

    await db.SaveChangesAsync();
    return Results.NoContent();
});

app.MapPost("/api/season-registration", async (JsonElement payload, HttpContext context, AppDbContext db) =>
{
    var user = await UserAuth.Current(context, db);
    if (user is null) return Results.Unauthorized();
    if (user.Username != "piero" && !await RouletteEnabled(db)) return Results.StatusCode(403);
    var request = JsonNode.Parse(payload.GetRawText()) as JsonObject;
    if (request?["category"] is not JsonValue categoryValue || !categoryValue.TryGetValue<string>(out var category)
        || (category != "A" && category != "C")
        || request["registrationId"] is not JsonValue idValue || !idValue.TryGetValue<string>(out var id) || !Guid.TryParse(id, out _)
        || request["expectedState"] is not JsonValue expectedValue || !expectedValue.TryGetValue<string>(out var expected)
        || request["nextCategory"] is not JsonObject next
        || next["teamCount"] is not JsonValue countValue || !countValue.TryGetValue<int>(out var count) || count < 3 || count > 20
        || next["teams"] is not JsonArray teams || teams.Count < count)
        return Results.BadRequest(new { error = "Registro incompleto." });
    var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    foreach (var team in teams.Take(count))
    {
        if (team?["name"] is not JsonValue nameValue || !nameValue.TryGetValue<string>(out var name) || string.IsNullOrWhiteSpace(name)
            || team["members"] is not JsonObject members) return Results.BadRequest();
        foreach (var tier in new[] { "A", "B", "C" })
            if (members[tier] is not JsonValue memberValue || !memberValue.TryGetValue<string>(out var member)
                || string.IsNullOrWhiteSpace(member) || !names.Add(member.Trim())) return Results.BadRequest();
    }
    await using var transaction = await db.Database.BeginTransactionAsync();
    var record = await db.AppStates.AsNoTracking().FirstOrDefaultAsync(row => row.Key == "default");
    if (record is null) return Results.Conflict();
    var current = JsonNode.Parse(record.Json)!.AsObject();
    if (current["categories"]?[category]?["registrationId"]?.GetValue<string>() == id)
        return Results.NoContent();
    if (record.Json != expected) return Results.Conflict();
    next["registrationId"] = id;
    current["categories"]![category] = next.DeepClone();
    if (request["archive"] is JsonObject archive)
    {
        archive["categoryId"] = category;
        archive["snapshot"] = JsonNode.Parse(record.Json)!["categories"]![category]!.DeepClone();
        if (current["archives"] is not JsonArray) current["archives"] = new JsonArray();
        current["archives"]!.AsArray().Add(archive.DeepClone());
    }
    var json = current.ToJsonString();
    var updatedAt = DateTimeOffset.UtcNow;
    // Compare-and-swap protects the archive and registration against concurrent saves.
    var changed = await db.AppStates.Where(row => row.Id == record.Id && row.Json == expected)
        .ExecuteUpdateAsync(update => update.SetProperty(row => row.Json, json).SetProperty(row => row.UpdatedAt, updatedAt));
    if (changed != 1) return Results.Conflict();
    PaymentAudit.Record(db, record.Json, json, user.Username);
    await db.SaveChangesAsync();
    await transaction.CommitAsync();
    return Results.NoContent();
});

app.MapGet("/api/payment-audit", async (HttpContext context, AppDbContext db) =>
{
    context.Response.Headers.CacheControl = "no-store";
    if (await UserAuth.Current(context, db) is null) return Results.Unauthorized();
    var rows = await db.AppStates.AsNoTracking().Where(row => row.Key.StartsWith("audit:")).OrderByDescending(row => row.Id).ToListAsync();
    return Results.Ok(rows.Select(row => JsonSerializer.Deserialize<JsonElement>(row.Json)));
});

app.MapPost("/api/presence", async (JsonElement payload, HttpContext context, AppDbContext db) =>
{
    var viewerId = payload.TryGetProperty("viewerId", out var viewerIdProperty)
        ? viewerIdProperty.GetString()
        : null;

    if (string.IsNullOrWhiteSpace(viewerId))
    {
        return Results.BadRequest(new { error = "viewerId is required" });
    }

    var now = DateTimeOffset.UtcNow;
    var user = await UserAuth.Current(context, db);
    viewerNames[viewerId] = user?.Username ?? "Visitante";
    activeViewers[viewerId] = now;
    RemoveExpiredViewers(activeViewers, now, viewerTimeout);
    foreach (var id in viewerNames.Keys) if (!activeViewers.ContainsKey(id)) viewerNames.TryRemove(id, out _);

    return Results.Ok(new
    {
        activeViewers = activeViewers.Count,
        sessionValid = user is not null,
        viewers = activeViewers.Keys.OrderBy(id => id).Select(id => new { name = viewerNames.GetValueOrDefault(id, "Visitante") })
    });
});

app.MapFallbackToFile("/tour-a/wrapped", "wrapped.html");
app.MapFallbackToFile("/tour-c/wrapped", "wrapped.html");
app.MapFallbackToFile("/tour-a/wrapped/{**path}", "wrapped.html");
app.MapFallbackToFile("/tour-c/wrapped/{**path}", "wrapped.html");
app.MapFallbackToFile("index.html");

app.Run();

static string ResolveConnectionString(IConfiguration configuration)
{
    var databaseUrl = Environment.GetEnvironmentVariable("DATABASE_URL");
    var configuredConnection = configuration.GetConnectionString("Default");
    var rawConnection = string.IsNullOrWhiteSpace(databaseUrl)
        ? configuredConnection
        : databaseUrl;

    if (string.IsNullOrWhiteSpace(rawConnection))
    {
        return "Data Source=tourvirtual.db";
    }

    return rawConnection.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase)
        || rawConnection.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase)
        ? ConvertDatabaseUrl(rawConnection)
        : rawConnection;
}

static bool IsPostgresConnectionString(string connectionString)
{
    return connectionString.StartsWith("Host=", StringComparison.OrdinalIgnoreCase)
        || connectionString.StartsWith("Server=", StringComparison.OrdinalIgnoreCase);
}

static string ConvertDatabaseUrl(string databaseUrl)
{
    var uri = new Uri(databaseUrl);
    var userInfo = uri.UserInfo.Split(':', 2);
    var query = ParseQuery(uri.Query);
    var builder = new NpgsqlConnectionStringBuilder
    {
        Host = uri.Host,
        Port = uri.Port > 0 ? uri.Port : 5432,
        Database = uri.AbsolutePath.TrimStart('/'),
        Username = Uri.UnescapeDataString(userInfo.ElementAtOrDefault(0) ?? string.Empty),
        Password = Uri.UnescapeDataString(userInfo.ElementAtOrDefault(1) ?? string.Empty),
        SslMode = ResolveSslMode(query),
        ChannelBinding = ResolveChannelBinding(query)
    };

    return builder.ConnectionString;
}

static Dictionary<string, string> ParseQuery(string query)
{
    return query
        .TrimStart('?')
        .Split('&', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
        .Select(part => part.Split('=', 2))
        .Where(parts => parts.Length == 2)
        .ToDictionary(
            parts => Uri.UnescapeDataString(parts[0]).Replace("_", string.Empty, StringComparison.OrdinalIgnoreCase),
            parts => Uri.UnescapeDataString(parts[1]),
            StringComparer.OrdinalIgnoreCase);
}

static SslMode ResolveSslMode(IReadOnlyDictionary<string, string> query)
{
    return query.TryGetValue("sslmode", out var sslMode)
        && Enum.TryParse<SslMode>(sslMode, ignoreCase: true, out var parsed)
            ? parsed
            : SslMode.Require;
}

static ChannelBinding ResolveChannelBinding(IReadOnlyDictionary<string, string> query)
{
    return query.TryGetValue("channelbinding", out var channelBinding)
        && Enum.TryParse<ChannelBinding>(channelBinding, ignoreCase: true, out var parsed)
            ? parsed
            : ChannelBinding.Prefer;
}

static string[] ResolveAllowedOrigins(IConfiguration configuration)
{
    var rawOrigins = Environment.GetEnvironmentVariable("ALLOWED_ORIGINS")
        ?? configuration["AllowedOrigins"]
        ?? string.Empty;

    return rawOrigins
        .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
        .Where(origin => Uri.TryCreate(origin, UriKind.Absolute, out _))
        .ToArray();
}

static bool IsAllowedOrigin(string origin, IReadOnlyCollection<string> allowedOrigins)
{
    if (allowedOrigins.Contains(origin, StringComparer.OrdinalIgnoreCase))
    {
        return true;
    }

    return Uri.TryCreate(origin, UriKind.Absolute, out var uri)
        && uri.Scheme == Uri.UriSchemeHttps
        && uri.Host.EndsWith(".vercel.app", StringComparison.OrdinalIgnoreCase);
}

static void RemoveExpiredViewers(
    ConcurrentDictionary<string, DateTimeOffset> activeViewers,
    DateTimeOffset now,
    TimeSpan viewerTimeout)
{
    foreach (var viewer in activeViewers)
    {
        if (now - viewer.Value > viewerTimeout)
        {
            activeViewers.TryRemove(viewer.Key, out _);
        }
    }
}

static string AdminToken(HttpContext context)
{
    var header = context.Request.Headers.Authorization.ToString();
    return header.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase)
        ? header[7..].Trim() : context.Request.Headers["X-Admin-Token"].ToString();
}

static string SessionKey(string token) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
