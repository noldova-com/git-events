# Agent instructions

Noldova owns this repository and makes the final decisions.

## Documents

Read the owner before you work on its subject, and change a rule there.

| When you… | Read |
|---|---|
| explain what the relay is, or what it keeps | [README.md](README.md) |
| change what it does about a threat, or review a change for risk | [README.md, Threats](README.md#threats-and-what-the-relay-does-about-them) |
| change how a token is checked, or what a connection may follow | [README.md, What a connection may follow](README.md#what-a-connection-may-follow) |
| change a limit or the memory it needs | [README.md, Limits](README.md#limits) and [The proxy](README.md#the-proxy) |
| change a message, a notice or a close code | [README.md, The live connection](README.md#the-live-connection-protocol-version-1) |
| change its settings, or how it is run | [README.md, Set it up](README.md#set-it-up) |
| change the tests, the checks or how the image is published | [README.md, Development](README.md#development) |
| write code, tests, documents or commits | the organization's standards, `https://github.com/noldova-com/.github/blob/main/standards/AGENTS.md` |

## Work

- Every pull request names the issue it resolves in this repository, such as `Closes #N`, and passes the checks the README's [Development](README.md#development) section lists.

## Rules

- The relay never logs a token, a repository or anything from a delivery, and writes nothing to disk.
- One client must never shut out or crash the relay for the others: whatever a client can make the relay hold or do has a limit.
- A connection follows only what one complete check of its own token found. When in doubt, close the connection: the app then reads at intervals.
- A notice carries ids and a commit, never a title, a name or a text.
- Apps that are installed already use the protocol. A change they can't read gets a new protocol version.
- A change to the signature check, the tokens, who gets a notice, or a limit is a risky change, and its review says so.
