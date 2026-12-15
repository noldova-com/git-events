# Git events

The live-updates relay for TeamRun's Git pane. A Git host sends its webhooks here. The relay checks each delivery, turns it into a bare notice ("repository 123, pull request 45, checks changed"), drops the rest, and passes the notice to each TeamRun app that follows that repository. The app then reads the details itself, with its own sign-in.

Nothing depends on the relay being up. When no relay is set, or it can't be reached, the app reads the host at intervals, as it did before.

This first version serves github.com only.

## What it keeps

Nothing on disk: the relay has no database, no files and no user accounts. In memory it holds:

- for each token with an open connection, the person's GitHub user id, and the ids of the repositories the token can read and of the App's installations these belong to, as its last check found them;
- for each open connection, its address, a fingerprint of its token and the ids of the repositories it follows, for at most an hour;
- for each token GitHub refused in the last 10 minutes, a fingerprint of it, at most 10,000;
- for each delivery of the last hour, a fingerprint of its content, so that it isn't taken twice. It keeps at most 100,000, and drops those older than an hour as new ones come.

It prints one line when it starts, with its port, one when a connection breaks, without saying whose or why, and at most one every 10 minutes that counts its answers. It never logs a token, a repository or anything from a delivery.

## Threats, and what the relay does about them

| Threat | What the relay does | What remains |
|---|---|---|
| **A forged delivery.** Someone else posts to the webhook address. | It checks GitHub's signature over the whole body, in constant time, before it reads anything from it. An unsigned or wrongly signed delivery gets 401 and no app hears of it. | Until it is refused, it takes room that real deliveries need: see the flood below. Whoever has the webhook secret can forge. A forged notice carries no data: it only makes apps read again, and each read counts against its person's own GitHub limit. Replace the secret if it leaks. |
| **A replayed delivery.** Someone sends a real, signed delivery again. | It remembers the content of each delivery it passed on for an hour and drops a second one. The delivery id and the event name don't count, because GitHub doesn't sign them. | A signed delivery stays valid until the secret is replaced. After an hour, after a restart, or after 100,000 newer deliveries, each stored one gets through once more as one extra notice. Sent again under another event's name, one that reports lost access can close the connections it concerns once more: those apps connect again. |
| **A person who loses access** to a repository. | When GitHub reports that a repository was made private or moved, that the App was removed or suspended, or that a person withdrew the App's authorization, the relay closes the connections of everyone it may concern at once. Each app connects again, and the relay asks GitHub afresh what the person can read. As a second guard, a connection lasts at most an hour. | What GitHub doesn't report to this App, or reports late, takes up to an hour: a removed collaborator, a removed member of an organization or team, and a team that lost a repository. Each new connection is checked afresh. Unless that check is complete and finds the same as before, the same token's other connections are closed too. The person's other tokens keep theirs, because a token may simply be allowed less than another. GitHub may also still answer with the old access right after a change. Until then the person sees that something changed, by number and commit. They can't read the change itself: GitHub refuses that. |
| **A person who follows a private repository they can't read.** | It passes notices only for repositories GitHub says that connection's own token can read through this GitHub App. What another token of the same person can read doesn't count, and a token that sees no installation of this App is turned away. It answers "refused" in the same way for a private repository and for one that doesn't exist. | Nothing. |
| **A token that leaks from the relay.** | It uses the token only to ask GitHub's API who the person is and which repositories they can read, follows no redirects, and then drops it. The token never reaches a log, an answer or an error. It goes only to `https://api.github.com`: no setting can change that. | The relay has no TLS of its own: without the HTTPS proxy, or with one that logs messages, tokens are readable. Whoever ends the HTTPS connection in front of the relay, such as Cloudflare or another service of that kind, can read them too. Such a token can do only what the GitHub App may do: read, and no code. |
| **Someone who controls the relay's machine.** | Nothing. | They see tokens as they arrive, who follows which repository, and when it changes. |
| **A false relay.** The app has a wrong address, or the address's domain is lost. | Nothing: the app decides whom it trusts, and checks only that the address has a valid certificate. | Whoever answers there gets the tokens of the apps that connect. Guard the domain and its certificates. |
| **A flood** of requests, connections, messages or data. | The limits below. One address, one person and everyone who hasn't signed in can each take only a part of the connections, the memory and the checks. | With enough addresses, someone can still fill the room for deliveries or connections. Let only GitHub reach the webhook's path: see "The proxy". |
| **Made-up tokens**, which the relay would ask GitHub about from its own address. | It asks about 20 at once, and 5 from one address, and doesn't ask about a refused token again for 10 minutes. | GitHub can still limit the relay's address. Connections then close with 1013, which says "try again", never that the token is bad. |
| **Strangers who cause real deliveries:** they install the App, or open issues and pull requests in a public repository. | It drops the oldest of the deliveries it remembers past its limit, and passes a notice only to those who follow that repository. | Each notice makes every app that follows the repository read GitHub, on its person's own limit. The app must join notices and limit its reads. |
| **Notices lost without a sign:** a delivery gets 503 or 408, and GitHub doesn't repeat it. | It counts them, for its operator. | The app believes that it is up to date. So it must still read now and then while it is connected. |
| **A web page** that makes its visitors' browsers connect. | It refuses a connection that names an `Origin`, as every browser does. | Nothing. |
| **One connection that breaks** while it is passed a notice. | It is closed, and the others still get the notice. | Nothing. |
| **What a notice itself tells.** It names a repository's id, a pull request, an issue, a run and a commit. | It goes only to people who can read that repository, and it has no title, name, text or author. | A notice still shows when a private repository is busy. Treat notices as private: don't log or store them. |

## What a connection may follow

One rule decides it, in `src/live/live-grants.ts`:

- What a connection may follow comes only from one complete, successful check of its own token with GitHub.
- A new check of a token replaces its whole list at once. An empty list is a valid one: nothing may be followed.
- GitHub's clear denial of one installation (403 without a rate limit, or 404, on any of its pages) is a complete answer about that installation: nothing of it may be followed, also not what its earlier pages listed. The others count as usual. An organization with single sign-on or an IP list may deny its part at any time.
- Any other end gives the connection nothing, and the relay closes it. This is so for a refused token, an error, a missing page, too many repositories, and a check during which another check of the same token ended.
- Nothing joins an old list with a new one.

So a check ends in one of these ways:

| The check | The new connection | Older connections of the same token |
|---|---|---|
| is complete, and finds the same as before | stays open | stay open |
| is complete, and finds anything else | stays open with the new list | are closed with 4003 |
| is complete, but the relay has no room for the connection | is closed with 1013 | stay open only if it found the same |
| finds no installation of the App | is closed with 4004 | are closed with 4003 |
| is refused with 401 | is closed with 4001 | are closed with 4003 |
| finds more than 5,000 repositories | is closed with 4005 | are closed with 4003 |
| fails in any other way: a rate limit, an error of GitHub, no answer in time, or 403 or 404 for the person or the list of installations | is closed with 1013 | are closed with 4003 |
| was overtaken: another check of the token ended while it ran, in whichever way | is closed with 4003 | stay open only if it is complete and found the same |
| was running when GitHub reported a change that concerns it | is closed with 4003 | are closed with 4003 |
| ends after its app has left | is gone | are closed with 4003 |

This expects one connection for each token. TeamRun works that way: each app signs in on its own, so it has its own token, and it opens one connection. A few connections with one token settle by themselves. Many of them, with slow answers from GitHub, can close one another for a long time. Nobody sees more than they may then, but those apps get no live updates until it settles.

A failed check closes the older connections too, because GitHub may have said that access was lost before the failure, and the relay doesn't work with half an answer. The apps read at intervals, and try again after growing, random waits.

Connections of other tokens never change, also not those of the same person. An installation that GitHub lists as suspended counts as none.

## Limits

| Limit | Value | Past it |
|---|---|---|
| Connections | 5,000, and 100 from one address | A new one gets 503. |
| Connections that haven't signed in yet | 500, and 20 from one address | A new one gets 503. Those that have signed in stay. |
| Connections of one GitHub user | 20 | The new one is closed with 1013. |
| Tokens being checked with GitHub at once | 20, and 5 from one address | The connection is closed with 1013. |
| Messages from one connection between two pings (30 seconds) | 100 | The connection is closed with 1008. |
| Data an app leaves unread | 64 KB | The connection is cut. |
| Repositories one token can read through the App | 5,000 | The connection is closed with 4005, and the app reads at intervals: the relay doesn't work with a list that is cut off. |
| Ids of repositories and installations held for everyone | 2,000,000 | A new connection is closed with 1013. |
| One answer from GitHub | 2 MB | The connection is closed with 1013. |
| Memory for deliveries being read | 16 MB, and 8 MB from one address | A new delivery gets 503. |
| Time to send a delivery's body | 5 seconds | The delivery gets 408. |
| Deliveries remembered | 100,000 | The oldest is forgotten. |

An IPv6 network (/64) counts as one address. Connections with the same token share one list of repositories.

Each check costs the person one GitHub request, one for each 100 installations and one for each 100 repositories. These count against that person's own hourly limit with GitHub, not a shared one.

## It runs as one copy

A copy passes a notice only to the apps connected to itself. With two copies, about half of the notices would be lost. While the one copy restarts, the apps read at intervals, then connect again.

GitHub doesn't repeat a delivery that failed, and the relay queues nothing. So an app must read each repository it shows once after every connection, and now and then while it is connected.

## Addresses

| Path | Who calls it | What it does |
|---|---|---|
| `POST /hooks/github/<app id>` | GitHub, for the GitHub App | Takes a delivery. |
| `GET /live` | The TeamRun app | A WebSocket, described below. |
| `GET /health` | Anyone | `{"version":"…","protocols":[1]}` |

The answers to a delivery:

| Status | Meaning |
|---|---|
| 202 | Taken. Events the relay doesn't follow get this too. |
| 200 | Dropped: the same content came within the last hour. |
| 400 | Signed, but not what the relay expects. |
| 401 | Not signed with the webhook secret. |
| 403 | The proxy didn't name the client's address. |
| 408 | Its body didn't arrive within 5 seconds. |
| 413 | Larger than 2 MB. |
| 503 | The relay is reading too many other deliveries. |

## The live connection, protocol version 1

The app sends JSON messages of at most 16 KB.

1. `{"authenticate":{"v":1,"server":"github.com","token":"…"}}`, within 10 seconds. The token is the person's token for the GitHub App. The relay answers `{"authenticated":{"server":"github.com"}}`.
2. `{"subscribe":{"server":"github.com","repositories":["123","456"]}}` follows repositories, by GitHub's numeric id. The relay answers `{"subscribed":{"server":"github.com","repositories":["123"],"refused":["456"]}}`. It refuses a repository the person can't read, and any beyond 1,000 on one connection.
3. `{"unsubscribe":{"server":"github.com","repositories":["123"]}}` stops following them. The relay answers `{"unsubscribed":{"server":"github.com","repositories":["123"]}}`.

Each notice for a followed repository arrives as:

```json
{ "v": 1, "server": "github.com", "repository": "123", "kind": "checks", "pullRequest": 45, "commit": "abc123", "run": null, "issue": null }
```

| `kind` | What changed | What it names |
|---|---|---|
| `pullRequest` | A pull request: opened, pushed to, edited, merged, closed and so on | `pullRequest`, `commit` |
| `reviews` | A pull request's reviews | `pullRequest`, `commit` |
| `checks` | A commit's checks or statuses | `commit`, and `pullRequest` when GitHub names exactly one |
| `run` | A GitHub Actions run | `run`, `commit`, and `pullRequest` when GitHub names exactly one |
| `issue` | An issue: closed or reopened, and no other change | `issue` |

GitHub names no pull request for a commit from a fork, so an app should match `checks` and `run` by `commit`. There are no notices for pushes: GitHub sends those only to an app that may read code, and this one can't.

The relay closes a connection with:

| Code | Meaning | What the app does |
|---|---|---|
| 1001 | The relay is restarting. | Connects again after growing, random waits. |
| 1003, 1008, 1009 | The message was binary, unknown, too large or not allowed yet, or a limit was passed. | Doesn't repeat it. |
| 1011 | The connection broke. | Connects again later. |
| 1013 | GitHub couldn't be asked about the token, or a limit was reached. | Connects again after growing, random waits, so that not all apps come back at once. |
| 4001 | No token came in time, or GitHub refused it. | Renews the token, or asks the person to sign in again. |
| 4002 | The relay doesn't speak that protocol version. | Reads at intervals. |
| 4003 | The hour is up, GitHub reported that access changed, or another check of the token ended. | Connects again after a random wait of up to 10 seconds. A change can close many connections at once, and GitHub may still answer with the old access right after it. |
| 4004 | The token sees no installation of the GitHub App. | Reads at intervals, and tries again now and then. |
| 4005 | The token can read more than 5,000 repositories through the GitHub App. | Says so in its settings, reads at intervals, and tries again now and then. |

The relay pings every 30 seconds, and ends a connection that didn't answer the last ping or that leaves more than 64 KB unread.

## Set it up

1. **Register a GitHub App.**
   - Enable **Device Flow**, and leave **Expire user authorization tokens** on.
   - Set the webhook's URL to `https://<your address>/hooks/github/<app id>` and give it a random secret of at least 32 characters.
   - Give it read-only access to Actions, Checks, Commit statuses, Issues, Metadata and Pull requests, and nothing else.
   - Subscribe it to Check run, Check suite, Issues, Pull request, Pull request review, Repository, Status and Workflow run. GitHub also sends the App's own events, about its installations and authorizations, without being asked.
2. **Put the secret in a file** named `github-webhook-secret`, in a folder only the relay can read.
3. **Run one copy** of the image, behind a proxy, as described below. It runs as a user without rights, on a read-only file system, and needs to reach only `api.github.com`.
4. **Install the GitHub App** on the repositories that should have live updates.

| Variable | Meaning |
|---|---|
| `GIT_EVENTS_SECRETS` | Required. The folder that holds `github-webhook-secret`. |
| `GIT_EVENTS_GITHUB_APP_ID` | Required. The GitHub App's id. |
| `GIT_EVENTS_ADDRESS_HEADER` | Required. The header in which your proxy names the client's address, such as `X-Forwarded-For`. With several addresses in it, the last one counts. |
| `GIT_EVENTS_PORT` | The port to listen on. The default is 8080. |
| `GIT_EVENTS_VERSION` | The version `/health` reports. The image sets it to its commit. |

## The proxy

The relay speaks plain HTTP and trusts its network, so never open its port to the internet. Whoever reaches it around the proxy can name any address, and so get past every limit for one address. The proxy must:

- serve HTTPS only, because apps send tokens over the connection, and pass WebSockets on `/live`. Plain HTTP gets an error and no redirect;
- be run by someone you trust with the tokens. Where a service such as Cloudflare ends the HTTPS connection, it sees every token and notice in the clear, so tell the people who use your relay;
- be the only one that can reach the relay's port, over the same machine or a private network;
- set the header of `GIT_EVENTS_ADDRESS_HEADER` to the client's address, replacing what the client sent in it, or adding to its end: the relay takes the last entry. It refuses a delivery or a connection without one with 403. With several proxies in a row, name a header that holds the client's address and not the address of the proxy before;
- let only GitHub reach `/hooks/`, by the addresses under `hooks` at `https://api.github.com/meta`. They change, so read them again regularly;
- limit how many new connections one address opens, for example to 30 a minute on `/live`;
- take bodies of at most 2 MB;
- leave a WebSocket open for an hour, and for at least a minute without data;
- log no headers, bodies or messages. The relay's addresses carry nothing secret, so a log of paths and statuses is fine.

Let the relay start again by itself when it stops, and give it a memory limit of 2 GB. That assumes all limits are reached at once:

| What | At most, about |
|---|---|
| Data that 5,000 apps leave unread, 64 KB each | 320 MB |
| What 5,000 apps follow, 1,000 repositories each | 300 MB |
| Ids of repositories and installations, 2,000,000 | 120 MB |
| Answers from GitHub for 20 checks, 2 MB each, as text and parsed | 250 MB |
| Deliveries being read | 16 MB |
| Deliveries and tokens remembered | 20 MB |
| Node.js and the connections themselves | 300 MB |

The image sets the heap limit of Node.js to 1,400 MB, so it doesn't depend on what Node.js chooses for the machine. The rest is for what Node.js keeps outside its heap.

## Watch it

At most every 10 minutes the relay prints what it answered since the last report, and nothing when nothing happened:

```
Since the last report: deliveries 202: 120, deliveries 401: 3, upgrades 503: 1, connections closed 4001: 2.
```

The numbers are the statuses and codes described above. `connections cut 1006` are apps that stopped reading or answering. Many 503, 408 or 1013 mean that a limit was reached. It names no person, repository or address.

## Replace the webhook secret

1. Add a new random secret to `github-webhook-secret`, on a line of its own, and restart the relay. It now takes both.
2. Set the new secret in the GitHub App, and check that a new delivery gets 202.
3. Remove the old line, and restart the relay.

When the secret has leaked, do all three at once.

## Check it

- `/health` answers 200 with the version you started.
- Close and reopen an issue in a repository that has the GitHub App. In the App's settings, under **Advanced**, **Recent Deliveries** shows that delivery with 202.
- Withdraw your own authorization of the App once, in your GitHub settings. The delivery `github_app_authorization` must have the action `revoked`, and the relay then closes your connection with 4003.
- 401 there means that the secret in the file isn't the App's. **Redeliver** gets 200 when the relay took the delivery within the last hour.

## Undo it

Turn off the GitHub App's webhook, uninstall the App, or stop the relay. Any of them is enough: the apps go back to reading at intervals. The relay leaves nothing behind.

## Development

```
npm ci
npm run check
npm test
```

`npm test` runs every test with coverage, and fails below 100% of lines, branches, functions and statements. `tests/main.test.ts` starts the real relay and covers `src/main.ts` and `src/relay.ts`, which the coverage leaves out. Tests give `Relay` the address of a made-up GitHub in code.

CI runs these on Linux, Windows and macOS. It also builds the image and starts it with 2 GB of memory. There it checks that `/health` answers with the commit, that the memory limit and the heap limit are the ones above, and that the relay stops by itself when asked.

A version tag, such as `v0.0.1`, publishes the image as `ghcr.io/noldova-com/git-events:<commit>`. It publishes the very image these checks ran on, and only when they and the tests passed. A push to `main` publishes nothing, and no workflow deploys the relay.

## License

MIT, as in [LICENSE](LICENSE).
