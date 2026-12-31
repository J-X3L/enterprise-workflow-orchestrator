# Enterprise Workflow Orchestrator

**Write a company rule the way you would say it. Get a working approval flow, with its gaps found before anyone uses it.**

Live app: https://enterprise-workflow-orchestrator.vercel.app  
Demo video: [docs/demo.mp4](docs/demo.mp4)

![The builder: rules on the left, blocks in the middle, checks on the right](docs/builder.png)

## The problem

Every company has rules like "anything over 500 needs a manager". They live in a policy document, while the work itself happens in email and chat. Requests get lost, nobody knows who has to decide, and the person who was refused never finds out why. Workflow tools fix this, but someone has to learn them first, and they run a flow with a hole in it without a word.

## What it does

1. **Reads rules.** Type `If the amount is over 500, ask the manager to approve.` and press **Turn into blocks**. A line it can't read is shown to you, never guessed at.
2. **Finds the gaps.** It warns when a rule uses an answer the form never asks for, when a path loops, when nobody can approve a step, and when a refusal reaches nobody. A workflow with a blocking problem can't go live.
3. **Builds by hand too.** Drag blocks onto the canvas, join them, and change their settings.
4. **Runs requests.** The board updates in every open window. Each approver sees the exact rule that brought the request to them.
5. **Explains itself.** Each request keeps a history of every step with the rule behind it.
6. **Connects.** Slack, Google Sheets, Salesforce, and any internal API that accepts JSON.
7. **Keeps to roles.** Admin, editor, approver and viewer. Nobody can approve their own request.
8. **Exports and imports** workflows as JSON.

| Live request | Decision |
|---|---|
| ![A request part-way through its workflow](docs/request.png) | ![An approver sees which rule asked them](docs/decision.png) |

## Try it in two minutes

1. Open the app and press **Add sample requests**.
2. Open **Workflows**, then **Expense approval**, and send a request for 900.
3. Open the app in a second window. Set **Viewing as** to *Chidi Eze, Manager* and approve it. Watch the first window finish on its own.
4. Make a **New workflow**, choose **Blank** and paste this. The check will find two gaps:

```
When someone submits a purchase with name and item.
If the cost is over 500, ask finance to approve.
Tell #buying on Slack that {{name}} can buy {{item}}.
```

## Rules it understands

| Write | Get |
|---|---|
| `When someone submits an expense with name, amount and reason.` | A request form |
| `If the amount is over 500, ask the manager to approve.` | A decision and an approval |
| `Ask finance to approve.` | An approval |
| `Add a row to the Expenses sheet.` | A Google Sheets row |
| `Create a lead in Salesforce.` | A Salesforce lead |
| `Tell #sales on Slack that {{company}} is a customer.` | A Slack message |
| `If it is refused, tell #sales on Slack that ...` | A message on the refusal path |

The reader is ordinary code in `src/workflow.ts`, with no AI model. The same text always gives the same workflow, and it costs nothing to run.

## How it is built

```mermaid
flowchart LR
  R[Rules in plain English] --> P[Reader]
  P --> W[(Workflow)]
  C[Drag and drop canvas] <--> W
  W --> K[Gap check]
  K -->|no blocking gaps| L[Live]
  L --> E[Engine]
  U[Request form] --> E
  A[Approver] --> E
  E --> B[Live board and history]
  E --> S["/api/send"]
  S --> Slack
  S --> Sheets[Google Sheets]
  S --> SF[Salesforce]
  E --> I[Internal API]
```

| File | Job |
|---|---|
| `src/workflow.ts` | Block types, the rule reader, layout, gap check, export and import |
| `src/engine.ts` | Roles, running a request step by step, decisions |
| `src/store.ts` | Saved state, live updates between windows, sending |
| `src/builder.tsx`, `src/canvas.tsx` | The editor |
| `src/pages.tsx` | Overview, request, workflows, connections, activity |
| `api/send.ts` | Passes messages on, to those three services only |

## Run it

Needs Node 24 or newer.

```
npm install
npm run dev
npm test
```

`npm run dev` doesn't serve `/api/send`. To try real connections on your machine, use `vercel dev`.

## Real connections

With no address set, a connection is in **practice mode**: the history shows exactly what would be sent. To send for real, view the app as *Omar Haddad, Admin* and open **Connections**.

- **Slack:** create an app, turn on Incoming Webhooks, paste the address. Slack ties each address to one channel, so messages arrive there whichever channel the rule names.
- **Salesforce:** turn on Web-to-Lead and paste your Organization ID.
- **Google Sheets:** in your sheet open Extensions, Apps Script, paste this, then deploy it as a web app that runs as you and that anyone can access.

```js
function doPost(e) {
  const { _sheet, ...answers } = JSON.parse(e.postData.contents)
  const book = SpreadsheetApp.getActive()
  const sheet = book.getSheetByName(_sheet) || book.insertSheet(_sheet || 'Requests')
  if (!sheet.getLastRow()) sheet.appendRow(['Received', ...Object.keys(answers)])
  // A leading quote keeps an answer that starts with = from running as a formula.
  sheet.appendRow([new Date(), ...Object.values(answers).map((v) => (/^[=+\-@]/.test(v) ? "'" + v : v))])
  return ContentService.createTextOutput('ok')
}
```

## What is not finished

This is a prototype.

- Workflows, requests, people and connection addresses are saved in your browser. Live updates work between windows of one browser, not between computers.
- **Viewing as** stands in for signing in. Roles are checked in the app, not on a server, so they show the design and don't yet protect real data.
- Requests move while the app is open in at least one window.
- The Slack, Google Sheets and Salesforce connections have been tested up to the point of sending, but not with real accounts.
- An internal API has to allow calls from this site (CORS).

Next: a shared database with sign-in and server-side role checks, reminders for approvals that wait too long, and more kinds of rule.

## Credits and disclosure

Made for the Dev Winter of Creativity hackathon.

- **Libraries:** React, React Router, React Flow (`@xyflow/react`), Tailwind CSS, Vite, TypeScript, Lucide icons.
- **Fonts:** Sora and Instrument Sans, both under the SIL Open Font License.
- **Services:** Vercel for hosting.
- **AI tools:** Claude Code was used extensively to design, write and test the code, and to write these documents and the demo video's script. An AI command centre, with an NVIDIA Nemotron model, was used for early planning. The demo video's voice is a computer voice.
- **Made for this project:** the idea, the rule reader, the gap check, the engine, the connections and the interface. No template or starter app was used for the product. The people and companies in the app are invented.
- **The app itself uses no AI** when it runs.
