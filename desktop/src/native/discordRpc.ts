// Discord presence is off in Dablo. Upstream's version used upstream's own
// Discord application and showed the user's Discord contacts an invitation to
// upstream's service, with a link to its site. The web setting that turns it
// on is hidden by the brand layer (brand/rules/wording.mjs); config.ts still
// calls these when the stored setting changes, so they stay, doing nothing.

export async function initDiscordRpc() {}

export async function destroyDiscordRpc() {}
