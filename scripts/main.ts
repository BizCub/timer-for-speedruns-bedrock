import { BlockVolume, Player, system, TicksPerSecond, world, type Dimension, type Vector3 } from "@minecraft/server";

const timeKey = "bizcub:timer_for_speedruns.ticks";
const finishKey = "bizcub:timer_for_speedruns.finished";
const end = "minecraft:the_end";
const portal = { includeTypes: ["minecraft:end_portal"] };
const dead = new Set<string>();
const nearPortal = new Map<string, number>();

function ticks(player: Player) {
    const value = player.getDynamicProperty(timeKey);
    return typeof value === "number" ? value : 0;
}

function format(time: number) {
    const seconds = Math.floor(time / TicksPerSecond);
    return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
        .map(value => String(value).padStart(2, "0")).join(":");
}

function atPortal(dimension: Dimension, { x, y, z }: Vector3) {
    const { min, max } = dimension.heightRange;
    const bottom = Math.max(min, Math.floor(y) - 1);
    const top = Math.min(max - 1, Math.floor(y) + 1);
    if (bottom > top) return false;
    const volume = new BlockVolume(
        { x: Math.floor(x - 0.3), y: bottom, z: Math.floor(z - 0.3) },
        { x: Math.floor(x + 0.3), y: top, z: Math.floor(z + 0.3) }
    );
    return dimension.containsBlock(volume, portal, true);
}

world.afterEvents.entityDie.subscribe(({ deadEntity }) => {
    if (!(deadEntity instanceof Player)) return;
    dead.add(deadEntity.id);
    nearPortal.delete(deadEntity.id);
});

world.afterEvents.playerLeave.subscribe(({ playerId }) => {
    dead.delete(playerId);
    nearPortal.delete(playerId);
});

world.afterEvents.playerSpawn.subscribe(({ player }) => {
    dead.delete(player.id);
    player.onScreenDisplay.setActionBar(format(ticks(player)));
});

world.afterEvents.playerDimensionChange.subscribe(({ player, fromDimension, fromLocation, toDimension }) => {
    const lastContact = nearPortal.get(player.id);
    nearPortal.delete(player.id);
    if (fromDimension.id !== end || toDimension.id !== "minecraft:overworld") return;
    if (dead.has(player.id) || player.getDynamicProperty(finishKey)) return;
    const recent = lastContact !== undefined && system.currentTick - lastContact <= 5;
    if (!recent && !atPortal(fromDimension, fromLocation)) return;

    player.setDynamicProperty(finishKey, true);
    const result = format(ticks(player));
    player.onScreenDisplay.setActionBar(result);
    system.runTimeout(() => {
        if (player.isValid) player.onScreenDisplay.setTitle(result, {
            fadeInDuration: 10, stayDuration: 70, fadeOutDuration: 20
        });
    }, TicksPerSecond);
});

system.runInterval(() => {
    for (const player of world.getAllPlayers()) {
        if (!player.isValid) continue;
        const finished = player.getDynamicProperty(finishKey) === true;
        const time = ticks(player) + (finished ? 0 : 1);
        if (!finished) player.setDynamicProperty(timeKey, time);
        if ((finished ? system.currentTick : time) % TicksPerSecond === 0 || time === 1) {
            player.onScreenDisplay.setActionBar(format(time));
        }
        if (finished || dead.has(player.id) || player.dimension.id !== end) continue;
        const location = player.location;
        if (Math.abs(location.x) <= 5 && Math.abs(location.z) <= 5 && atPortal(player.dimension, location)) {
            nearPortal.set(player.id, system.currentTick);
        }
    }
}, 1);
