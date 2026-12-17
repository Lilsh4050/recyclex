import type { ReactNode } from 'react'
import { Link, NavLink, useParams } from 'react-router-dom'

export function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="top">
        <Link to="/" className="brand">
          ReCycle<b>X</b>
        </Link>
        <nav>
          {[
            ['/services', 'Services'],
            ['/how-it-works', 'How it works'],
            ['/about', 'About'],
            ['/contact', 'Contact'],
          ].map(([to, t]) => (
            <NavLink key={to} to={to}>
              {t}
            </NavLink>
          ))}
        </nav>
        <Link to="/auth" className="button">
          Log in / Sign up
        </Link>
      </header>
      {children}
      <footer>
        <span>ReCycleX · Repair It. Reuse It. Recycle It.</span>
        <span>
          {Object.entries(PAGES).map(([slug, p]) => (
            <Link key={slug} to={`/legal/${slug}`}>
              {p[0]}
            </Link>
          ))}
        </span>
      </footer>
    </>
  )
}

const SERVICES = [
  ['Doorstep repair', 'Raise one request and receive quotations from verified centers that cover your PIN code.'],
  ['Guided troubleshooting', 'Safe first checks before you book, with the summary carried into your request.'],
  ['Tracked visits', 'See who is coming, each status change and any extra cost before it is done.'],
  ['Sell or refurbish', 'Ask verified centers what your old appliance is worth. You decide.'],
  ['Responsible recycling', 'Request a pickup and see the handover to a recycler recorded.'],
  ['Invoices and history', 'Keep quotations, invoices, warranty notes and ratings in one place.'],
]
const FLOW = [
  ['Describe the fault', 'Choose the appliance, add photos and a preferred time.'],
  ['Compare quotations', 'Price, visit time, warranty and ratings side by side.'],
  ['Choose one center', 'Only that center receives your address and phone number.'],
  ['Follow the repair', 'Approve extra costs, get the invoice and rate the service.'],
]
const Cards = ({ items, numbered }: { items: string[][]; numbered?: boolean }) => (
  <div className="grid">
    {items.map(([t, d], i) => (
      <div className="card" key={t}>
        {numbered && <span className="num">{i + 1}</span>}
        <h3>{t}</h3>
        <p className="muted">{d}</p>
      </div>
    ))}
  </div>
)

export function Landing() {
  return (
    <>
      <section className="hero">
        <p className="eyebrow">Appliance repair · Resale · E-waste</p>
        <h1>Repair it before you replace it.</h1>
        <p>Compare quotations from repair centers near you, choose one, and follow the visit from your phone.</p>
        <div className="row center">
          <Link to="/auth" className="button light">
            Book a repair
          </Link>
          <Link to="/how-it-works" className="button ghost">
            See how it works
          </Link>
        </div>
      </section>
      <main>
        <h2>How it works</h2>
        <Cards items={FLOW} numbered />
        <h2>What you can do</h2>
        <Cards items={SERVICES} />
      </main>
    </>
  )
}
export const Services = () => (
  <main>
    <h1>Services</h1>
    <Cards items={SERVICES} />
  </main>
)
export const HowItWorks = () => (
  <main>
    <h1>How it works</h1>
    <Cards items={FLOW} numbered />
    <p>A requested time is a preference until a center confirms it in a quotation that you select.</p>
  </main>
)
export const About = () => (
  <main>
    <h1>About ReCycleX</h1>
    <p>ReCycleX connects people who have faulty appliances with repair centers, and helps keep usable equipment out of the waste stream.</p>
    <p>ReCycleX coordinates services. It does not itself repair appliances or run recycling facilities.</p>
  </main>
)
export const Contact = () => (
  <main>
    <h1>Contact</h1>
    <p>A public support channel has not been set up yet. Signed-in customers can raise a complaint from the job page.</p>
  </main>
)

/** Change together with the draft texts below, and in 0007 for technician terms. */
export const TERMS_VERSION = '2026-12-17'

const PAGES: Record<string, [string, string[]]> = {
  privacy: [
    'Privacy',
    [
      'We collect your name, phone, email, address, appliance details and files you upload, to arrange and record services.',
      'Quoting centers see your locality, PIN code, problem description and photos. Only the center you select, and its assigned technician, see your contact details.',
      'If you use the AI assistant, the text you type is sent to an AI provider. Do not type names, addresses or phone numbers there.',
      'Location is optional and used only when you press a button to share it. You can ask for account deletion from your profile.',
    ],
  ],
  terms: [
    'Terms',
    [
      'ReCycleX is a platform that introduces customers to independent service centers, which are responsible for their work.',
      'A quotation is not a booking. A booking exists when you select a quotation.',
      'You must give accurate information and keep your login to yourself.',
      'Service centers and their technicians must protect customer data and use it only for the job.',
    ],
  ],
  cancellation: [
    'Cancellation',
    [
      'You can cancel before the technician is on the way. A center can release a job before work starts, and your request reopens.',
      'A new visit time takes effect only when the other side accepts it.',
      'ReCycleX does not take payments, so refunds are between you and the service center.',
      'Complaints can be filed from the job page. The center can reply, and you mark the complaint resolved.',
    ],
  ],
  'center-agreement': [
    'Service center agreement',
    [
      'Between [operator name] and a service center that registers on ReCycleX.',
      'The center holds every licence and registration its work needs, and submits true documents for verification.',
      'The center is responsible for its quotations, its technicians, the quality and safety of its work, its warranty and the money it collects.',
      'Extra charges are added only after the customer approves them. Parts and labour are shown on the invoice.',
      'Customer details are used only for the job they were given for, are not sold or used for marketing, and any loss or misuse is reported to [contact email] without delay.',
      'E-waste goes only to an authorised recycler or collector, and the handover is recorded.',
      'ReCycleX may suspend a center for false information, unsafe work or misuse of data.',
    ],
  ],
  'technician-terms': [
    'Technician terms',
    [
      'You work for, or under contract with, the service center that invited you. ReCycleX does not employ you.',
      'Use a customer’s name, phone, address and photos only for the assigned job. Do not copy, share or keep them.',
      'Enter the start and completion codes only when the customer gives them to you.',
      'Record the work and any extra charge truthfully, and ask for approval before doing extra work.',
      'Do not attempt work that is unsafe or that you are not trained for. Keep your login to yourself.',
    ],
  ],
  retention: [
    'Data retention',
    [
      'Proposed periods, not yet enforced by the software: job records and invoices [period]; uploaded photos and documents [period]; complaints [period].',
      'Nothing is deleted automatically today. When a customer asks for account deletion, an administrator removes their name, contact details and addresses from records.',
      'Uploaded files and the login itself are not yet removed by that step. Ask [contact email] about them.',
    ],
  ],
  recycling: [
    'E-waste',
    [
      'ReCycleX is not a certified recycler or collection operator.',
      'Centers must record the recycler and authorisation number at handover. ReCycleX does not yet verify these independently.',
      'Remove personal data from phones and computers before collection.',
    ],
  ],
}
export function Legal() {
  const page = PAGES[useParams().page ?? '']
  if (!page)
    return (
      <main>
        <p>Page not found.</p>
      </main>
    )
  return (
    <main>
      <h1>{page[0]}</h1>
      <p className="warning">Draft. This text has not had legal review. Words in [brackets] are still to be decided.</p>
      {page[1].map((p) => (
        <p key={p}>{p}</p>
      ))}
    </main>
  )
}
