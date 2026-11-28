import { MikkunMessage, PillLink } from "../components/ui";

// Placeholders for the screens built in HANDOFF steps 4–5.

export function DealSoon() {
  return (
    <MikkunMessage mood="naughty" title="Mikkun wants a word…" sub="…but he's still practising his speech. His secret deal opens very soon. Come back in a bit!">
      <PillLink to="/wishlist" sub="Still editable until the draw">Back to my wishlist</PillLink>
    </MikkunMessage>
  );
}

export function WaitingSoon() {
  return (
    <MikkunMessage mood="cute" title="You're all set!" sub="Mikkun is waiting for everyone else to join. The draw happens once everyone is done.">
      <PillLink to="/wishlist">My wishlist</PillLink>
    </MikkunMessage>
  );
}

export function BoxSoon() {
  return <MikkunMessage mood="naughty" title="The draw happened!" sub="Your box is being wrapped. Come back soon to unwrap your person~" />;
}
