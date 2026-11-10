import { useSearchParams } from 'react-router-dom'
import { PageHeader } from '../components/layout/PageHeader'
import { Segmented } from '../components/motion/Segmented'
import { BudgetsTab } from '../components/plan/BudgetsTab'
import { DebtsTab } from '../components/plan/DebtsTab'
import { GoalsTab } from '../components/plan/GoalsTab'

const TABS = ['budgets', 'goals', 'debts'] as const
type Tab = (typeof TABS)[number]

/** Budgets, savings goals and debts: the planning side of the app. */
export function Plan() {
  const [params, setParams] = useSearchParams()
  const raw = params.get('tab')
  const tab: Tab = TABS.includes(raw as Tab) ? (raw as Tab) : 'budgets'

  return (
    <div>
      <PageHeader title="Plan" />
      <Segmented<Tab>
        role="tabs"
        className="mb-4"
        label="Plan sections"
        value={tab}
        onChange={(t) => setParams(t === 'budgets' ? {} : { tab: t }, { replace: true })}
        options={[
          { value: 'budgets', label: 'Budgets' },
          { value: 'goals', label: 'Goals' },
          { value: 'debts', label: 'Debts' },
        ]}
      />
      {tab === 'budgets' && <BudgetsTab />}
      {tab === 'goals' && <GoalsTab />}
      {tab === 'debts' && <DebtsTab />}
    </div>
  )
}
