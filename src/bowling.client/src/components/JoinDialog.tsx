import { useEffect, useRef } from 'react'

interface Props {
  /** Wer dazukommt (noch nicht im Spiel) */
  names: string[]
  /** So viele Frames haben die anderen gerade gespielt; kann sich ändern, solange die Rückfrage offen ist (andere Geräte) */
  framesBehind: number
  /** `rotate`: reihum mitspielen, fehlende Frames am Ende; `catch-up`: fehlende Frames sofort nachholen; null: abgebrochen */
  onClose: (choice: 'rotate' | 'catch-up' | null) => void
}

/**
 * Rückfrage beim Hinzufügen in ein laufendes Spiel. Natives `<dialog>`: Fokus, Escape, Klick daneben (`closedby`) und
 * Schließen per `<form method="dialog">` erledigt der Browser; die Wahl steht danach in `returnValue`.
 */
export function JoinDialog({ names, framesBehind, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => ref.current?.showModal(), [])

  const frame = framesBehind + 1
  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby="join-title"
      {...{ closedby: 'any' }}
      onClose={(e) => {
        const value = e.currentTarget.returnValue
        onClose(value === 'rotate' || value === 'catch-up' ? value : null)
      }}
    >
      <form method="dialog">
        <h2 id="join-title">
          {names.length === 1 ? `${names[0]} kommt dazu` : `${names.length} Spieler kommen dazu`}
        </h2>
        {names.length > 1 && <p className="dialog__names">{names.join(', ')}</p>}
        <p>Die anderen sind in Frame {frame}. Wie geht es weiter?</p>
        <div className="dialog__options">
          <button value="catch-up">
            <strong>Fehlende Frames zuerst nachholen</strong>
            <span>Sofort dran, bis gleichauf mit den anderen</span>
          </button>
          <button value="rotate">
            <strong>Reihum mitspielen</strong>
            <span>Ab Frame {frame} je Runde einen Frame, die fehlenden am Ende</span>
          </button>
        </div>
        <button value="" className="button dialog__cancel">
          Abbrechen
        </button>
      </form>
    </dialog>
  )
}
