/**
 * KeyTwo's interface text, keyed. Write `t('nav.home')` or `t('common.editName', { name })` (lib/i18n.ts)
 * instead of English in the component: the key is checked by TypeScript, `{placeholders}` are filled
 * in, and every language gets the whole sentence (numbers and names included) instead of pieces.
 *
 * Translations live in lib/fil.ts (`FIL_MESSAGES`); a key without one shows this English text.
 * `messages.test.ts` lists keys that still need Filipino and checks the placeholders match.
 */
export const EN = {
  // Navigation
  'nav.overview': 'Overview',
  'nav.moneyFlow': 'Money flow',
  'nav.planning': 'Planning',
  'nav.more': 'More',
  'nav.home': 'Home',
  'nav.wallets': 'Wallets',
  'nav.transactions': 'Transactions',
  'nav.income': 'Income',
  'nav.plan': 'Budgets & goals',
  'nav.planShort': 'Plan',
  'nav.reports': 'Reports',
  'nav.coach': 'Coach',
  'nav.tools': 'Tools',
  'nav.settings': 'Settings',
  'nav.activity': 'Activity',
  'nav.add': 'Add',

  // Common
  'common.save': 'Save',
  'common.cancel': 'Cancel',
  'common.close': 'Close',
  'common.done': 'Done',
  'common.next': 'Next',
  'common.back': 'Back',
  'common.skip': 'Skip for now',
  'common.share': 'Share',
  'common.copy': 'Copy',
  'common.copied': 'Copied',
  'common.editName': 'Edit {name}',
  'common.deleteName': 'Delete {name}',
  'common.removeName': 'Remove {name}',
  'common.left': '{amount} left',
  'common.daysLeft': '{days} days left',
  'common.dayLeft': '1 day left',
  'common.perPayday': '{amount} per payday',
  'common.perMonth': '{amount} a month',

  // Recurring-charge detection
  'recurring.title': 'Looks like a regular bill',
  'recurring.sub': 'These came back at about the same amount. Schedule them so they show up in your forecast.',
  'recurring.seen': 'Paid {count} times, about every {every}',
  'recurring.schedule': 'Schedule',
  'recurring.subscription': 'Subscription',
  'recurring.dismiss': 'Not a bill',
  'recurring.scheduled': '{name} is now a scheduled bill',
  'recurring.week': 'week',
  'recurring.twoWeeks': '2 weeks',
  'recurring.month': 'month',
  'recurring.year': 'year',

  // Year cash-flow projection
  'outlook.title': 'The year ahead',
  'outlook.sub': 'Planned pay, bills, card payments and installments, month by month. Everyday spending is estimated from your last three months.',
  'outlook.months': '{count} months',
  'outlook.in': 'In',
  'outlook.out': 'Out',
  'outlook.end': 'End of month',
  'outlook.lowest': 'Tightest month: {month} ({amount})',
  'outlook.allGood': 'Every month ends above zero.',
  'outlook.thirteenth': '13th month',
  'outlook.installmentEnds': '{name} installment ends',
  'outlook.everyday': 'Everyday spending (estimate)',

  // "You owe me" share cards
  'owe.share': 'Send a reminder',
  'owe.title': 'Friendly reminder',
  'owe.youOwe': 'You owe {name}',
  'owe.forWhat': 'For {what}',
  'owe.since': 'Since {date}',
  'owe.paid': 'Paid so far {amount}',
  'owe.message': 'Hi {name}! Friendly reminder from KeyTwo: {amount} for {what}. Salamat!',
  'owe.messageNoWhat': 'Hi {name}! Friendly reminder from KeyTwo: {amount} pa. Salamat!',
  'owe.image': 'Share as image',
  'owe.text': 'Copy message',
  'owe.sms': 'Text message',

  // Envelopes
  'env.title': 'Payday envelopes',
  'env.sub': 'Give every peso of this payday a job before you spend it. Pay yourself first: savings come off the top.',
  'env.payday': 'This payday',
  'env.toAssign': 'Still to assign',
  'env.overAssigned': 'Over by {amount}',
  'env.assigned': 'Every peso has a job',
  'env.add': 'Add envelope',
  'env.name': 'Envelope name',
  'env.amount': 'Amount',
  'env.savingsFirst': 'Pay yourself first',
  'env.spent': '{spent} of {amount} spent',
  'env.fromBudgets': 'Start from my budgets',
  'env.empty': 'No envelopes yet. Start from your budgets or add one.',
  'env.payAmount': 'Pay received',

  // Goal what-if
  'whatIf.title': 'What if I save more?',
  'whatIf.extra': 'Extra per payday',
  'whatIf.reach': 'You reach it {when}',
  'whatIf.sooner': '{months} months sooner',
  'whatIf.soonerOne': '1 month sooner',
  'whatIf.same': 'Same date as now',
  'whatIf.never': 'At this pace you won’t reach it. Try saving a little each payday.',
  'whatIf.deadline': 'Target date',
  'whatIf.onTrack': 'On track for {date}',
  'whatIf.behind': 'To make {date}, save {amount} per payday',

  // Monthly mini-Wrapped
  'mini.title': '{month} wrapped',
  'mini.share': 'Share card',
  'mini.debtFree': 'Debt-free!',
  'mini.paidOff': 'Paid off {name}',
  'mini.goalDone': 'Reached {name}',
  'mini.streak': '{days}-day no-spend streak',
  'mini.saved': 'Saved {percent}% of income',
  'mini.topCategory': 'Most spent on {name}',
  'mini.noMilestones': 'Keep going: milestones show up here.',

  // Receipt line items
  'lines.title': 'Items on the receipt',
  'lines.found': '{count} items found',
  'lines.split': 'Split by category',
  'lines.none': 'No item lines found. The total is still filled in.',

  // Household view
  'house.title': 'Household view',
  'house.sub': 'A read-only snapshot of the shared budget for someone at home. They see the budget, bills and goals, not your wallets or history.',
  'house.make': 'Make a snapshot link',
  'house.code': 'Snapshot code',
  'house.open': 'Open a snapshot',
  'house.paste': 'Paste a snapshot code',
  'house.viewing': 'Shared by {name} · {date}',
  'house.readOnly': 'Read-only snapshot',
  'house.bills': 'Bills this month',
  'house.budgets': 'Budgets',
  'house.goals': 'Goals',
  'house.invalid': 'This snapshot code isn’t valid.',
  'house.pin': 'Optional: protect with a PIN',
  'house.empty': 'Nothing in this snapshot yet: no budgets, bills or goals were set up when it was made.',

  // First payday walkthrough
  'walk.title': 'Set up your first payday',
  'walk.step1': 'When is your next payday?',
  'walk.step2': 'How much do you usually receive?',
  'walk.step3': 'Which wallet does it go to?',
  'walk.step4': 'How often?',
  'walk.done': 'Your pay cycle is ready',
  'walk.doneSub': 'KeyTwo now counts your budget from payday to payday and tells you if you’ll make it.',
  'walk.amount': 'Usual take-home pay',
  'walk.date': 'Next payday',
  'walk.twiceMonth': 'Twice a month (15th and 30th)',
  'walk.monthly': 'Monthly',
  'walk.biweekly': 'Every 2 weeks',
  'walk.weekly': 'Weekly',
  'walk.start': 'Set up payday',
  'walk.banner': 'Tell KeyTwo when you get paid, and it can tell you if your money will last.',

  // Forecast widget
  'widget.forecastTitle': 'Until payday',
  'widget.forecastLine': '{amount} left for {days} days',
} as const

export type MessageKey = keyof typeof EN
