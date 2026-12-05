import { TriangleAlert } from 'lucide-react'
import * as motion from 'motion/react-m'
import { useConfirm } from '../../store/useConfirm'
import { Button } from './Button'
import { Modal } from './Modal'

/** Single global confirm dialog driven by `confirmDialog()` in store/useConfirm. */
export function ConfirmDialog() {
  const { open, options, settle } = useConfirm()
  return (
    <Modal
      open={open}
      compact
      title={options.title}
      onClose={() => settle(false)}
      footer={
        <>
          <div className="flex-1" />
          <Button variant="ghost" onClick={() => settle(false)}>
            Cancel
          </Button>
          <Button variant={options.danger ? 'dangerSolid' : 'primary'} onClick={() => settle(true)} data-autofocus>
            {options.confirmLabel ?? 'Confirm'}
          </Button>
        </>
      }
    >
      <div className="flex gap-3">
        {options.danger && (
          <motion.span
            className="grid size-10 shrink-0 place-items-center rounded-full bg-danger/15 text-danger"
            initial={{ rotate: 0 }}
            animate={{ rotate: [0, -14, 12, -8, 6, 0] }}
            transition={{ duration: 0.6, delay: 0.15 }}
          >
            <TriangleAlert size={19} />
          </motion.span>
        )}
        {options.body && <p className="text-sm leading-relaxed text-muted">{options.body}</p>}
      </div>
    </Modal>
  )
}
