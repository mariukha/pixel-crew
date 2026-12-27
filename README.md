# Pixel Crew

All your coding agents as pixel people in one room.

![Two agents work as a team. One builds, the other finds a mistake, the first one fixes it, and they agree](pixel-crew.gif)

Run ten sessions at once and you get ten people. They type when they edit, look through papers when they read, and walk to the robot when the tests run. When one needs you, he waves a red flag. When the limit is used up, he goes to sleep. The room grows when more of them come.

All of it comes from the real logs of Claude Code, Codex, Gemini CLI and Antigravity.

## Start

**[Look around in the browser](https://mariukha.github.io/pixel-crew/demo.html)** first, with made-up agents and nothing to install.

For your own agents you need Node 20 or newer and git. One line starts it:

```
npx github:mariukha/pixel-crew
```

Add `--demo` for made-up agents, or `check` to see in a few lines what was found. If it already runs, starting it again just opens the page. With a copy of this folder, write `node bin/pixel-crew.js` instead of the `npx` part.

## In the notch of a Mac

![Three agents in the notch, and one of them waits for an answer](notch.png)

![The room opened from the notch](notch-open.png)

Double-click `start.command`, or run `npx github:mariukha/pixel-crew app`. It makes a small app in your Applications folder and opens it. The app lives in the notch: it shows who is at work and how many wait for you. When someone needs you, a line comes out of it. Move the mouse there, and the whole room opens. One button opens the page, or brings it forward if it is open already. There you talk to agents and start new ones. Click a person first, and the page opens at that one. The place, costumes and pets are the same in both.

On a screen without a notch it hangs at the top in the middle. Nothing is compiled or downloaded. The page asks once whether to start it together with your Mac. After an update of Pixel Crew, make the app again.

## What you can do

- **See who needs you.** They come first in the list. Turn on *Call me* to hear a sound and get a notification.
- **Give your OK.** When Claude Code or Codex asks whether it may run something, answer on the page. See below.
- **Talk to one agent.** Click a person to read its whole talk and write to it. See below.
- **Go to an agent.** One button brings its window to the front, or opens the session in a new terminal if it has none. Bringing a window forward works on macOS. The first time, the system asks for permission.
- **Start a new agent.** Press N, write the task, choose the tool and pick the folder. You talk to it on the page, or in a terminal if you like that more.
- **Make a team.** One agent builds, another checks, and a third may plan before them. See below.
- **Pass the work on.** Drag the sheet to another person. A new agent of that kind starts with a note made from the log and from git, and goes on with the work or only checks it.
- **Keep order.** Give names by clicking on them, and send home those who have finished.
- **See what changed.** One button shows the changes in the files that are not committed yet.
- **Write ahead.** A message to an agent at work waits on the page and goes out when it has finished.
- **See the helpers.** Subagents are small robots next to their boss.

## Places, costumes and pets

![The places: an office, a cabin, a library, the Moon, a pirate ship and others](places.png)

Press V. There are 24 places, 35 costumes and 17 pets. People dress for the place unless you choose something else, and the shirt always keeps the colour of the tool. The light follows the time outside, and you can have a new place every day.

Most things answer when you click them. Try the fireplace, the car, the rocket, the coffee, the robot, the plants and the pet, or click on the floor to call the pet. When an agent finishes its work, something happens in the room too.

To add a place, copy one in `public/scenes.js` and change it.

## Teams

Press T, write the task and choose who plans, who builds and who checks, and for each the model and how much it should think. The lists come from the tools themselves. You can also just write it: "Claude, write the code, and Gemini, check it" fills in the roles. Only the builder is needed, so a team may be one, two or three agents. The same tool may take several roles: a second Codex that checks the first one has a memory of its own and looks with fresh eyes. An agent can also check itself. It stays in the same talk, builds, checks, fixes and checks again, and stops when all is well. Then they work by themselves:

1. The builder does the work and writes a report.
2. The checker gets the task, the report and the real changes in the files, taken from git. It answers with a list of problems, or accepts the work.
3. The problems go back to the builder. Every agent keeps its own session, so it remembers all it has done and heard.
4. They stop when they agree, after two checks (three if you do not save limits), or when one of them has a question for you.

You see their talk on the page and can write to them at any time, to all or to only one. A message to one is not given to the others, and that one is asked not to mention it. It is not a lock: the others still see what changes in the files. If one runs out of limit, put another in its place: it gets the talk so far. Nothing is committed for you, and your git index is not touched.

By default Claude Code, Gemini CLI and Antigravity may only change files in a team. If you allow commands, they run them without asking, so do that only in projects you trust. Codex always runs commands in its own sandbox. 

A team works while Pixel Crew runs. If you close it, press *Go on* next time.

## Talking to one agent

A message from the page goes into the agent's own session, so it remembers everything. If its window is open, the text is copied and the window comes forward: one conversation in two places would lose half of what was said. When Pixel Crew cannot tell, it asks you.

An agent that you talk to on the page changes files, and runs commands only if you tick the box. If something was refused, you see it.

## Your OK on the page

The page asks once whether Claude Code and Codex may ask here too. You can also turn it on with `pixel-crew answers`, and off with `answers off`. It adds one hook to `~/.claude/settings.json` and `~/.codex/hooks.json` and leaves the rest as it is.

Then a red card shows the whole command, with *Allow* and *No*. There is no "always": each answer is for one command.

- **Claude Code** asks in its window at the same time, and the first answer counts. In a talk on the page it can ask too, for up to ten minutes.
- **Codex** shows nothing in its window while it waits for the page. So it waits at most 40 seconds, and only while the page is in sight. The first time, it asks whether you trust the hook.
- A team does not ask, because nobody sits beside it.
- Gemini CLI and Antigravity still ask only in their own windows.

If Pixel Crew is closed, all of them ask as they always did.

## An agent calls another

Write "create a Codex and hand everything over to it" in the talk on the page, and the window for passing work opens. No agent is asked, so it costs nothing.

Your agents can also do it themselves, in a terminal or anywhere else, once they have the skill below. The newcomer waits at the door until you let it in. When it has finished, one button sends its answer back to the one who called.

## A skill for your agents

With it you can say to any agent "see what Codex did", "who else works here?" or "hand this over to Gemini". The agent then runs one of three short commands:

```
pixel-crew crew            who else is at work, where, and on which files
pixel-crew read <name>     what another one was asked, said and changed
pixel-crew invite <tool>   ask you to let a new one in
```

The page asks once whether to teach them. Otherwise use the link in *Help*, or `node bin/pixel-crew.js teach`. It puts one small file into the skills folder of Claude Code, Codex, Gemini CLI and Antigravity, those that you use, and `forget` removes it.

It is a skill and not an MCP server on purpose. The tools of a server are described in every talk and use your limits all the time. A skill adds two lines, and the rest is read only when it is needed. No agent waits for another or asks again and again.

What one agent reads about another goes to its own company's model, as when you hand work over. Keys and passwords that Pixel Crew recognises are hidden.

## Limits

Watching costs nothing: Pixel Crew only reads files. Limits are used when an agent gets a message, as in a terminal. A team uses more than one agent, so give it only work worth checking.

*Save limits* is on for new teams: two checks, shorter messages, no helper agents. A team also stops and asks before a turn when a tool has 10% or less left, if that tool shows its limit. Each talk shows the tokens spent, without those read again from the cache, and warns you when it has grown long.

## What goes from one agent to another

When you pass the work on by hand, the next agent does not get the memory of the first one, because no tool can read another's. It gets the note and, if you leave the box ticked, a file with the whole conversation: your messages, the answers, and which commands ran and files changed. *Go to it* is different: it is the same session with everything it remembers.

Read the note before you pass it on, because it goes to another company's model. Keys and passwords that Pixel Crew recognises are hidden.

## Bring any agent or script

Anything that can run a command can have a desk:

```
node bin/pixel-crew.js tell "Night bot" run "Copying photos"
node bin/pixel-crew.js tell "Night bot" ask "The disk is full"
node bin/pixel-crew.js tell "Night bot" done
```

States: `think` `read` `write` `run` `ask` `done` `limit` `error` `stopped`. Tell it again at least every 10 minutes while it works, or it counts as stopped.

## Good to know

- Tried with Claude Code 2.1, Codex 0.180 and Gemini CLI 0.74 on Linux. Teams with Antigravity follow its documentation and are not tried yet. The tests also run on macOS and Windows, but nobody has worked with it on Windows yet.
- Everything stays on your computer. The page answers only on `localhost` and only with the key from the link in the terminal. Names, notes and the key are kept in `~/.pixel-crew`.
- Codex and Antigravity show how much limit is left, for the next hours and for the week, each with its own bar. Claude Code and Gemini CLI write it down only once it is used up.
- Without the hook, agents do not tell that they wait for permission. If an edit hangs for 12 seconds, the person says that he is *probably* waiting for you.
- Someone who finished stays for half an hour and then goes home. The list keeps the last 12 hours, or as many as you set with `--hours`.
- Up to 35 people fit into the room. The list has everyone.
- The page speaks English, Ukrainian and Polish.

## Change it

To read the logs of another tool, write a small reader like those in `src/readers`, add it to `src/watch.js` and its start command to `src/brief.js`. Its shirt and hat are one line in `public/room.js`. The room is drawn with rectangles, so there are no pictures to edit. `npm test` runs the tests and `npm run build` renews `demo.html`.

MIT license.
