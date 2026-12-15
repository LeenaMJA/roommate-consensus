import Image from 'next/image'
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { Building2, X } from 'lucide-react'
import type { Member, Listing } from '../lib/types'

export function Modal({
  title,
  close,
  children,
  error,
  busy,
  wide = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  error: string
  busy: boolean
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const alert = useRef<HTMLParagraphElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    // Close before React detaches the dialog so the browser can restore its opener.
    return () => dialog.close()
  }, [])
  useLayoutEffect(() => {
    if (error) alert.current?.focus()
  }, [error])
  return (
    <dialog
      ref={ref}
      className={wide ? 'wide' : ''}
      aria-labelledby="modal-title"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
      onClick={(e) => {
        if (e.target === ref.current && !busy) close()
      }}
    >
      <div className="dialog-body">
        <div className="split dialog-title">
          <h2 id="modal-title">{title}</h2>
          <button className="icon-only" aria-label="Close" onClick={close} disabled={busy}>
            <X />
          </button>
        </div>
        <fieldset disabled={busy} aria-busy={busy}>
          {children}
        </fieldset>
        {busy && (
          <p className="dialog-progress" role="status">
            Working…
          </p>
        )}
        {error && (
          <p className="error" ref={alert} tabIndex={-1} role="alert">
            {error}
          </p>
        )}
      </div>
    </dialog>
  )
}
export function Avatar({ member, index }: { member: Member; index: number }) {
  const words = member.name.trim().split(/\s+/)
  const initials = [words[0], ...(words.length > 1 ? words.slice(-1) : [])]
    .map((s) => Array.from(s)[0])
    .join('')
    .toUpperCase()
  return (
    <span className={'avatar bg' + (index % 5)} title={member.name} aria-hidden="true">
      {initials}
    </span>
  )
}
export function Avatars({ members }: { members: Member[] }) {
  return (
    <span className="avatars">
      {members.slice(0, 4).map((m, i) => (
        <Avatar key={m.id} member={m} index={i} />
      ))}
      {members.length > 4 && <span className="avatar bg3">+{members.length - 4}</span>}
    </span>
  )
}
export function Photo({ listing, demo }: { listing: Listing; demo: boolean }) {
  const slug = listing.url.split('/').at(-1)
  const sample = demo
    ? (
        { 'https://homes.example/birch': 'birch', 'https://homes.example/juniper': 'juniper' } as Record<
          string,
          string
        >
      )[listing.url]
    : null
  const fixture =
    demo && listing.id.startsWith('06060000-1111-4000-9111-') && slug && /^[a-z]+$/.test(slug)
  return sample || fixture ? (
    <Image
      src={'/apartments/' + (sample || slug) + '.webp'}
      fill
      alt=""
      sizes="(max-width:670px) 100vw,(max-width:980px) 50vw,410px"
      unoptimized
    />
  ) : (
    <span className="no-photo">
      <Building2 size={42} strokeWidth={1.4} />
      No photo
    </span>
  )
}
export function Currency({ value }: { value?: string }) {
  const top = ['CAD', 'USD', 'EUR', 'GBP', 'AUD', 'NZD', 'INR', 'JPY', 'MXN']
  return (
    <label>
      Currency
      <select name="currency" defaultValue={value || 'CAD'}>
        {top.concat(Intl.supportedValuesOf('currency').filter((c) => !top.includes(c))).map((c) => (
          <option key={c}>{c}</option>
        ))}
      </select>
    </label>
  )
}
export function Cover() {
  return (
    <Image
      className="cover"
      preload
      src="/neighborhood.png"
      alt=""
      height={724}
      width={2172}
      sizes="(max-width:670px) 66vw, 550px"
    />
  )
}
