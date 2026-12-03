# Guest data (Sam)

`sam-guest-fixture.json` is the hand-authored guest fixture (source of truth) for Manifest, journal, chats, meditations, and Focus.

`guest-heal-seed.json` supplies the current Heal shape (qualities, mood confirms, carrying-it items) and the guest support `account.country` / `account.nation`. It replaces `heal_items` from the hand fixture at seed time.

`sam-outline.json` / legacy `sam-fixture.json` are leftover from the earlier Sonnet path and are not used.

Edit the hand fixture and/or Heal seed, deploy backend (so the Lambda bundle picks it up), then **Reset** a guest account.
