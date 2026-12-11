import { ApiError } from "./api";

// Friendly copy for the error codes the database functions raise.
const MESSAGES: Record<string, string> = {
  bad_invite: "Hmm, that code isn't right. Check the group chat.",
  not_logged_in: "Mikkun forgot who you are. Pick your name again.",
  not_admin: "Organizers only. Nice try~",
  registration_closed: "Registration isn't open yet. Soon!",
  already_joined: "This name already has a PIN. Enter it to log in.",
  unknown_person: "Mikkun can't find that name. Ask the organizer.",
  bad_pin_format: "Your PIN is 4 numbers.",
  over_budget: "That's over budget. Pick something cheaper, onegai.",
  bad_price: "Add a price in yen.",
  empty_title: "What is it? Type the item first.",
  wishlist_full: "5 things max. Remove one to add another.",
  wishlist_too_short: "Add at least 3 things first.",
  locked_after_draw: "The draw happened, so this is locked now.",
  wishlist_closed: "Wishlists are closed now. Ask the organizer if something is wrong.",
  not_drawn_yet: "The draw hasn't happened yet.",
  name_taken: "That name is already here. If it's you, tap it above. If not, add a last initial (like Ken S).",
  bad_name: "Just your first name, onegai. Letters only, up to 20.",
  too_many_people: "The list is full. Ask the organizer.",
  not_everyone_ready: "Not everyone is ready yet.",
  already_drawn: "The draw already ran. It can't be redone.",
  run_the_draw_first: "Run the draw before moving to that stage.",
  reason_required: "Type a short reason first (5+ letters).",
  type_wipe_to_confirm: "Type WIPE to confirm.",
  type_undo_to_confirm: "Type UNDO to confirm.",
  boxes_already_opened: "Someone already opened their box, so the draw can't be undone. Use loop repair instead.",
  repair_breaks_dont_match: "That would match a don't-match pair. Tick the box to do it anyway.",
  too_few_people: "Needs at least 3 people.",
  not_in_the_loop: "That person isn't in the draw.",
  staging_only: "That only works on the staging site.",
  type_start_over_to_confirm: "Type START OVER to confirm.",
  wipe_not_due: "Not yet. The wipe unlocks 14 days after exchange day.",
  no_exchange_day: "Set exchange day first. The wipe unlocks 14 days after it.",
  exchange_in_past: "Exchange day can't be in the past.",
  invite_too_short: "The invite code needs at least 8 letters or numbers.",
  same_person: "Pick two different people.",
  cannot_remove_yourself: "You can't remove yourself.",
  not_found: "That's gone already. Try refreshing.",
  not_configured: "The app isn't connected to its database yet.",
  network_error: "No connection. Check your internet and try again.",
};

export function errorCode(e: unknown): string {
  if (e instanceof ApiError) return e.code;
  return "network_error";
}

export function friendlyError(e: unknown): string {
  const code = errorCode(e);
  if (MESSAGES[code]) return MESSAGES[code];
  if (/fetch|network|Failed/i.test(code)) return MESSAGES.network_error;
  return "Gomen ne, something went wrong. Try again?";
}
