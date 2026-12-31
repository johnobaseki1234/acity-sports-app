# Saturday scorer handover

Plan for three two-hour slots in Ghana time. Before each game, confirm the fixture, home and away teams, assigned device and scorer role. Choose a backup scorer and keep an independent record of the score, period and last play.

| Slot | Practice scenario | Pass condition |
| --- | --- | --- |
| First | Football goal during a connection drop | The event stays pending, syncs once on reconnect and the next scorer can log the following goal. |
| Second | Basketball three-pointer with a lost reply | The saved play appears once and the incoming home scorer still has only home controls. |
| Third | Period ends while a play is pending | The play stays available for review. Opening another fixture does not move the play to that game. |

## At the change of scorer

1. Use a break in play. Keep the same device, browser and tab. Only hand it to someone authorized for that role.
2. Tap **Hand over**. Compare the fixture, sides, score, period and last play with the independent record. The clock is unaffected. Check the shootout tally separately if applicable.
3. When the queue is clear and the score matches, the incoming scorer taps **Take over scoring**. Wait for **Shift started**. One person logs the next play.
4. Before leaving the fixture, reconcile the score and pending events. Record unresolved issues for the official before moving on.

## If the check fails

- Keep the tab open and keep a separate record of any new plays. Avoid clearing storage or re-entering plays on another device.
- Reconnect and check the event log. A lost reply can mean the play already saved. Use **Retry sync** only after verifying the play is missing. Use **Check again** once the queue clears.
- If the period has closed or the score differs, involve the match official. Do not remove a local entry just to clear the warning.

## Repeat the browser rehearsal

From the repository root with project dependencies and Chrome installed, run `node e2e/rehearsal/run.mjs`. It mounts the scoring engine and handover dialog with synthetic matches. The browser uses IndexedDB and a simulated server. Network calls are intercepted.

This checks same-device changes in a short simulation. A full six-hour shift, physical tablet, separate scorer accounts, multiple devices and an isolated database still need a field rehearsal.
