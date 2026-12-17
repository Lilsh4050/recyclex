import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { CATEGORIES, Field, Form, Select } from '../lib/ui'

type Message = { role: 'user' | 'assistant'; content: string }
const GENERAL = [
  'Is the power switch on, and does another device work in the same socket?',
  'Is the plug fully inserted, with no visible damage to the cord? Do not touch a damaged cord.',
  'Is there any burning smell, smoke, leak or spark? If yes, stop and book a technician.',
]
const GUIDE: Record<string, string[]> = {
  'Washing Machine': [
    'Is the door or lid fully closed?',
    'Is the water tap open and the drain hose free of kinks?',
    'Is a child lock or delay start on?',
  ],
  'Air Conditioner': [
    'Is the remote set to cool, with fresh batteries?',
    'Is the air filter visibly dusty?',
    'Is anything blocking the outdoor unit?',
  ],
  Refrigerator: ['Is the door seal closing fully?', 'Is the thermostat set correctly?', 'Is there space around the back for air?'],
  Laptop: [
    'Does the charging light come on?',
    'Does it respond after holding the power button for 15 seconds?',
    'Is an external screen showing anything?',
  ],
  'Mobile Phone': [
    'Does it charge with another cable and charger?',
    'Is the battery swollen? If yes, stop using it now.',
    'Does it restart when you hold the power button?',
  ],
  'Water Purifier': ['Is the inlet water tap open?', 'Is the filter change indicator on?'],
  Geyser: [
    'Is the indicator lamp on?',
    'Is there water around the unit? If yes, switch off at the mains only if it is safe and dry there.',
  ],
}

export default function Assistant() {
  const [category, setCategory] = useState('')
  const [chat, setChat] = useState<Message[]>([])
  const [offline, setOffline] = useState('')
  const navigate = useNavigate()

  async function send(f: FormData) {
    const next: Message[] = [...chat, { role: 'user', content: String(f.get('text')) }]
    const { data, error } = await supabase.functions.invoke('assistant', { body: { category, messages: next.slice(-10) } })
    if (error || !data?.reply) {
      const body = await (error as { context?: Response } | null)?.context?.json?.().catch(() => null)
      setOffline(body?.error ?? 'The AI assistant is not available right now.')
      setChat(next)
      return
    }
    setOffline('')
    setChat([...next, { role: 'assistant', content: data.reply }])
  }
  const summary = () =>
    chat
      .map((m) => `${m.role === 'user' ? 'Customer' : 'Assistant'}: ${m.content}`)
      .join('\n')
      .slice(0, 1800)
  const book = () =>
    navigate('/new', {
      state: {
        category,
        description: chat
          .filter((m) => m.role === 'user')
          .map((m) => m.content)
          .join('. ')
          .slice(0, 800),
        summary: summary(),
      },
    })

  if (!category)
    return (
      <>
        <h1>Troubleshooting assistant</h1>
        <div className="card">
          <Form submit="Start" onSubmit={async (f) => setCategory(String(f.get('category')))}>
            <Select label="Which appliance?" name="category" options={CATEGORIES} />
          </Form>
        </div>
      </>
    )
  return (
    <>
      <h1>{category} help</h1>
      <p className="warning">
        Preliminary guidance only, not a diagnosis. Never open an appliance, touch exposed wiring or handle a damaged battery.
      </p>
      <div className="chat" aria-live="polite">
        {chat.map((m, i) => (
          <p key={i} className={m.role}>
            {m.content}
          </p>
        ))}
      </div>
      {offline && (
        <div className="card">
          <p className="muted">{offline}</p>
          <b>Basic safety checklist (fixed text, not AI)</b>
          <ul>
            {[...GENERAL, ...(GUIDE[category] ?? [])].map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="card">
        <Form key={chat.length} submit="Send" onSubmit={send}>
          <Field label={chat.length ? 'Your reply' : 'Describe the problem'} name="text" type="textarea" maxLength={600} />
        </Form>
      </div>
      <div className="row">
        <button type="button" onClick={book}>
          Book a repair with this summary
        </button>
        <button
          type="button"
          className="secondary"
          onClick={() => {
            setCategory('')
            setChat([])
            setOffline('')
          }}
        >
          Start again
        </button>
      </div>
    </>
  )
}
