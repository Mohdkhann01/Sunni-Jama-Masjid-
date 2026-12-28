import { Modal } from './Controls.jsx'
export function PrintCard({ children, close, title }) {
  return (
    <Modal close={close} title={title}>
      <article className="paper">{children}</article>
      <button className="btn primary" onClick={() => window.print()}>
        Print / Save PDF
      </button>
    </Modal>
  )
}
