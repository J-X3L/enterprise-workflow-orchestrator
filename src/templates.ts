export const TEMPLATES = [
  {
    name: 'Expense approval',
    about: 'Small claims go straight through. Big ones need people.',
    rules: `When someone submits an expense with name, amount and reason.
If the amount is over 500, ask the manager to approve.
If the amount is over 5,000, also ask finance to approve.
Then add a row to the Expenses sheet.
Tell #finance on Slack that {{name}} can claim {{amount}} for {{reason}}.
If it is refused, tell #expenses on Slack that {{name}}'s claim for {{amount}} was refused.`,
  },
  {
    name: 'New customer hand-off',
    about: 'A won deal reaches Salesforce, Slack and finance at once.',
    rules: `When someone submits a customer with company, contact, email and value.
Create a lead in Salesforce.
If the value is at least 10,000, ask finance to approve.
Tell #sales on Slack that {{company}} is a customer.
If it is refused, tell #sales on Slack that finance refused {{company}}.`,
  },
  {
    name: 'Software access',
    about: 'Security sees anything that touches customer data.',
    rules: `When someone requests access with name, tool, reason and data.
Ask the manager to approve.
If the data contains customer, ask security to approve.
Tell #it-help on Slack that {{name}} needs {{tool}}.
If it is refused, tell #it-help on Slack that {{name}} was refused {{tool}}.`,
  },
  {
    name: 'Leave request',
    about: 'Long leave needs HR as well as a manager.',
    rules: `When someone asks for leave with name, days and dates.
Ask the manager to approve.
If the days is over 10, ask HR to approve.
Add a row to the Leave sheet.
If it is refused, tell #people on Slack that {{name}}'s leave was refused.`,
  },
]
