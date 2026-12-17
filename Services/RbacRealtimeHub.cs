using System.Collections.Concurrent;
using System.Text.Json;
using System.Threading.Channels;

namespace MiniRBAC.Services;

public sealed record RbacRealtimeEvent(
    string Type,
    Guid OrgId,
    DateTime AtUtc,
    object? Data = null);

public sealed class RbacRealtimeHub
{
    private readonly ConcurrentDictionary<Guid, Channel<RbacRealtimeEvent>> _subscribers = new();

    public (Guid Id, ChannelReader<RbacRealtimeEvent> Reader) Subscribe()
    {
        var id = Guid.NewGuid();
        var channel = Channel.CreateBounded<RbacRealtimeEvent>(new BoundedChannelOptions(64)
        {
            FullMode = BoundedChannelFullMode.DropOldest,
            SingleReader = true,
            SingleWriter = false
        });
        _subscribers[id] = channel;
        return (id, channel.Reader);
    }

    public void Unsubscribe(Guid id)
    {
        if (_subscribers.TryRemove(id, out var ch))
        {
            ch.Writer.TryComplete();
        }
    }

    public void Publish(string eventType, Guid orgId, object? data = null)
    {
        var evt = new RbacRealtimeEvent(eventType, orgId, DateTime.UtcNow, data);
        foreach (var pair in _subscribers)
        {
            pair.Value.Writer.TryWrite(evt);
        }
    }

    public static string SerializePayload(RbacRealtimeEvent evt) =>
        JsonSerializer.Serialize(new
        {
            type = evt.Type,
            orgId = evt.OrgId,
            atUtc = evt.AtUtc,
            data = evt.Data
        });
}
