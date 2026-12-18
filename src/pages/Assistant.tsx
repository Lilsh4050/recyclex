import { Bot, RotateCcw, Wrench } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ApplianceIcon } from '../lib/art'
import { supabase } from '../lib/supabase'
import { CATEGORIES, Field, Form } from '../lib/ui'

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
  const [waiting, setWaiting] = useState(false)
  const navigate = useNavigate()

  async function ask(text: string) {
    const next: Message[] = [...chat, { role: 'user', content: text }]
    setChat(next)
    setWaiting(true)
    try {
      const { data, error } = await supabase.functions.invoke('assistant', { body: { category, messages: next.slice(-10) } })
      if (error || !data?.reply) {
        const body = await (error as { context?: Response } | null)?.context?.json?.().catch(() => null)
        setOffline(body?.error ?? 'The AI assistant is not available right now.')
        return
      }
      setOffline('')
      setChat([...next, { role: 'assistant', content: data.reply }])
    } finally {
      setWaiting(false)
    }
  }
  const send = async (f: FormData) => ask(String(f.get('text')))
  const SUGGESTIONS = [
    'It will not turn on',
    'It is making a strange noise',
    'It stopped working suddenly',
    'It is not working as well as before',
  ]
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
        <div className="page-head">
          <div>
            <h1>Troubleshooting assistant</h1>
            <p className="muted">
              Pick your appliance and describe the problem. You will get safe first checks, then you can book a repair.
            </p>
          </div>
        </div>
        <div className="appliances">
          {CATEGORIES.map((c) => (
            <button type="button" key={c} onClick={() => setCategory(c)}>
              <ApplianceIcon category={c} size={28} />
              {c}
            </button>
          ))}
        </div>
      </>
    )
  const reset = () => {
    setCategory('')
    setChat([])
    setOffline('')
  }
  return (
    <>
      <div className="page-head">
        <div>
          <h1>{category} help</h1>
        </div>
        <button type="button" className="secondary sm" onClick={reset}>
          <RotateCcw size={15} aria-hidden="true" /> Start new conversation
        </button>
      </div>
      <p className="warning">
        Preliminary guidance only, not a diagnosis. Never open an appliance, touch exposed wiring or handle a damaged battery.
      </p>
      <div className="chat-shell">
        <div className="chat-head">
          <span className="tile">
            <Bot size={20} aria-hidden="true" />
          </span>
          <div>
            <b>ReCycleX assistant</b>
            <small>AI-assisted, for first checks only</small>
          </div>
        </div>
        <div className="chat" aria-live="polite">
          <p className="assistant">
            Hi! I can suggest safe first checks for your {category.toLowerCase()}. What seems to be the problem? Please do not type names,
            addresses or phone numbers.
          </p>
          {chat.map((m, i) => (
            <p key={i} className={m.role}>
              {m.content}
            </p>
          ))}
          {waiting && (
            <p className="assistant typing" role="status" aria-label="Assistant is typing">
              <i />
              <i />
              <i />
            </p>
          )}
        </div>
        {offline && (
          <div className="card" style={{ margin: '0 1.2rem 1rem' }}>
            <p className="muted">{offline}</p>
            <b>Basic safety checklist (fixed text, not AI)</b>
            <ul>
              {[...GENERAL, ...(GUIDE[category] ?? [])].map((q) => (
                <li key={q}>{q}</li>
              ))}
            </ul>
          </div>
        )}
        {chat.length === 0 && (
          <div className="chips">
            {SUGGESTIONS.map((t) => (
              <button type="button" key={t} onClick={() => ask(t)}>
                {t}
              </button>
            ))}
          </div>
        )}
        <div className="composer">
          <Form key={chat.length} quiet submit="Send" onSubmit={send}>
            <Field label={chat.length ? 'Your reply' : 'Describe the problem'} name="text" type="textarea" maxLength={600} />
          </Form>
        </div>
      </div>
      <div className="row start" style={{ marginTop: '1rem' }}>
        <button type="button" onClick={book}>
          <Wrench size={16} aria-hidden="true" /> Book a repair with this summary
        </button>
      </div>
    </>
  )
}
