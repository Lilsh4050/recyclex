import {
  AirVent,
  ArrowRight,
  BadgeCheck,
  Bot,
  CalendarClock,
  CircleCheck,
  Handshake,
  Laptop,
  Leaf,
  ListChecks,
  Mail,
  MapPin,
  Menu,
  Microwave,
  Receipt,
  Recycle,
  Refrigerator,
  Scale,
  Smartphone,
  Sparkles,
  Truck,
  Tv,
  WashingMachine,
  Wrench,
  X,
  Zap,
} from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import { Link, NavLink, useLocation, useParams } from 'react-router-dom'
import { EcoArt, HeroArt, Logo } from '../lib/art'

const NAV = [
  ['/', 'Home'],
  ['/how-it-works', 'How It Works'],
  ['/services', 'Services'],
  ['/about', 'About'],
  ['/contact', 'Contact'],
] as const
const START = '/auth?mode=signup'

export function PublicLayout({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs only when the page changes, on purpose
  useEffect(() => {
    setOpen(false)
    window.scrollTo(0, 0)
  }, [pathname])
  if (pathname === '/auth') return <>{children}</>
  return (
    <div className="site">
      <a className="skip" href="#content">
        Skip to content
      </a>
      <header className={`top ${open ? 'open' : ''}`}>
        <div className="wrap">
          <Link to="/" className="brand" aria-label="ReCycleX home">
            <Logo />
          </Link>
          <button
            type="button"
            className="nav-toggle"
            aria-expanded={open}
            aria-controls="site-nav"
            aria-label="Menu"
            onClick={() => setOpen(!open)}
          >
            {open ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
          </button>
          <nav id="site-nav" aria-label="Main">
            {NAV.map(([to, t]) => (
              <NavLink key={to} to={to} end>
                {t}
              </NavLink>
            ))}
          </nav>
          <div className="actions">
            <Link to="/auth" className="button ghost">
              Log in
            </Link>
            <Link to={START} className="button">
              Get Started
            </Link>
          </div>
        </div>
      </header>
      <main id="content" className="page-public">
        {children}
      </main>
      <Footer />
    </div>
  )
}

function Footer() {
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="foot-grid">
          <div>
            <Link to="/" className="brand">
              <Logo light />
            </Link>
            <p>
              Repair It. Reuse It. Recycle It. We connect people with service centers that repair, resell or responsibly recycle appliances.
            </p>
          </div>
          <div>
            <h4>Explore</h4>
            {NAV.map(([to, t]) => (
              <Link key={to} to={to}>
                {t}
              </Link>
            ))}
          </div>
          <div>
            <h4>Customer support</h4>
            <Link to="/contact">Contact us</Link>
            <Link to="/legal/cancellation">Cancellation</Link>
            <Link to="/auth">Log in</Link>
            <Link to={START}>Create an account</Link>
          </div>
          <div>
            <h4>Legal</h4>
            {Object.entries(PAGES).map(([slug, p]) => (
              <Link key={slug} to={`/legal/${slug}`}>
                {slug === 'terms' ? 'Terms and Conditions' : slug === 'privacy' ? 'Privacy Policy' : p[0]}
              </Link>
            ))}
          </div>
        </div>
        <div className="foot-base">
          <span>© {new Date().getFullYear()} ReCycleX. Legal pages are drafts.</span>
          <span>ReCycleX coordinates services. Repairs and recycling are done by independent partner centers.</span>
        </div>
      </div>
    </footer>
  )
}

const TRUST = [
  [Scale, 'Multiple repair quotations', 'Compare price, visit time and warranty side by side.'],
  [Bot, 'AI-assisted troubleshooting', 'Safe first checks before you book. Guidance only, not a diagnosis.'],
  [BadgeCheck, 'Verified service centers', 'Only centers verified by ReCycleX can send quotations.'],
  [Truck, 'Doorstep repair', 'A technician visits you at the time you confirm.'],
  [Recycle, 'Repair, resell or recycle', 'Decide what is best for the appliance, with partner help.'],
] as const
const FLOW = [
  [ListChecks, 'Describe your appliance problem', 'Choose the appliance, say what is wrong and add photos if you like.'],
  [Bot, 'Get AI-assisted troubleshooting', 'Try safe first checks. The summary can be carried into your request.'],
  [Scale, 'Receive multiple quotations', 'Verified centers that cover your PIN code send their quotes.'],
  [Handshake, 'Select your preferred center', 'Only the center you choose receives your address and phone number.'],
  [Wrench, 'Get your appliance repaired', 'Follow the technician, approve any extra cost, receive an invoice.'],
  [Recycle, 'Choose repair, resale or recycling', 'If repair is not worth it, ask centers for a resale offer or a recycling pickup.'],
] as const
const SERVICES = [
  [AirVent, 'AC repair', 'Cooling faults, gas and filter issues'],
  [Refrigerator, 'Refrigerator repair', 'Not cooling, noise and door seals'],
  [WashingMachine, 'Washing machine repair', 'Drum, drain and spin faults'],
  [Tv, 'TV repair', 'Display, power and sound problems'],
  [Laptop, 'Laptop and computer repair', 'Charging, boot and screen faults'],
  [Microwave, 'Microwave repair', 'Heating and panel problems'],
  [Smartphone, 'Mobile and electronics', 'Charging, battery and screen issues'],
  [Zap, 'Other appliances', 'Water purifiers, geysers and more'],
] as const
const WHY = [
  [Scale, 'Compare multiple quotations', 'See several prices before you commit to anyone.'],
  [Handshake, 'Choose your own service center', 'You decide. Nothing is assigned to you.'],
  [Bot, 'AI-based preliminary troubleshooting', 'Safe checks that may save you a visit.'],
  [MapPin, 'Track your repair', 'Every step from booking to invoice, in one place.'],
  [Receipt, 'Transparent estimates', 'Extra costs need your approval before they are charged.'],
  [Recycle, 'Resale and recycling options', 'Not worth repairing? Ask for an offer or a pickup.'],
] as const

export function Landing() {
  return (
    <>
      <section className="hero">
        <div className="container hero-grid">
          <div>
            <span className="pill">
              <Sparkles aria-hidden="true" /> Appliance repair, resale and recycling
            </span>
            <h1>
              Give Your Electronics a <em>Second Life.</em>
            </h1>
            <p className="lead">
              Get trusted doorstep repairs, compare service quotations, and choose whether to repair, resell or recycle your appliances —
              all in one place.
            </p>
            <div className="row start">
              <Link to={START} className="button lg">
                Get Started <ArrowRight size={18} aria-hidden="true" />
              </Link>
              <Link to="/how-it-works" className="button secondary lg">
                Explore How It Works
              </Link>
            </div>
            <p className="muted" style={{ marginTop: '1.2rem', fontSize: '0.9rem' }}>
              <CircleCheck size={16} aria-hidden="true" style={{ verticalAlign: '-3px', color: '#16a34a' }} /> Your address is shared only
              with the center you choose.
            </p>
          </div>
          <div className="hero-art">
            <HeroArt />
          </div>
        </div>
      </section>

      <section className="trust-strip" aria-label="Key benefits">
        <div className="container trust-grid">
          {TRUST.map(([Icon, t, d]) => (
            <div className="trust-item" key={t}>
              <span className="ico">
                <Icon size={22} aria-hidden="true" />
              </span>
              <div>
                <b>{t}</b>
                <span>{d}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="section" aria-labelledby="how">
        <div className="container">
          <div className="section-head">
            <span className="eyebrow">How it works</span>
            <h2 id="how">From a broken appliance to a decision you are happy with</h2>
            <p>Six simple steps, and you stay in control at every one of them.</p>
          </div>
          <div className="steps-flow">
            {FLOW.map(([Icon, t, d], i) => (
              <div className="flow-card" key={t}>
                <span className="n">{i + 1}</span>
                <Icon className="ico" size={26} aria-hidden="true" />
                <h3>{t}</h3>
                <p>{d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section tint" aria-labelledby="svc">
        <div className="container">
          <div className="section-head">
            <span className="eyebrow">Services</span>
            <h2 id="svc">What can we help you fix?</h2>
            <p>Raise one request for any of these and compare what centers near you offer.</p>
          </div>
          <div className="svc-grid">
            {SERVICES.map(([Icon, t, d]) => (
              <Link to={START} className="svc" key={t}>
                <span className="tile">
                  <Icon size={26} aria-hidden="true" />
                </span>
                <b>{t}</b>
                <span>{d}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="section eco" aria-labelledby="eco">
        <div className="container eco-grid">
          <div>
            <span className="eyebrow">Sustainability</span>
            <h2 id="eco">Repair More. Waste Less.</h2>
            <p>
              Many appliances are thrown away for faults that a technician could fix. Repairing extends the life of what you already own,
              resale gives working equipment another owner, and a recorded handover keeps true e-waste with an authorised recycler.
            </p>
            <ul>
              <li>
                <Leaf size={20} aria-hidden="true" /> Repair first, so fewer working-life years are wasted
              </li>
              <li>
                <Recycle size={20} aria-hidden="true" /> Ask partners for a resale or refurbish offer
              </li>
              <li>
                <CircleCheck size={20} aria-hidden="true" /> Recycling pickups are tracked until the partner records the handover
              </li>
            </ul>
          </div>
          <div className="eco-art">
            <EcoArt />
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="why">
        <div className="container">
          <div className="section-head">
            <span className="eyebrow">Why ReCycleX</span>
            <h2 id="why">Built so that you stay in control</h2>
          </div>
          <div className="why-grid">
            {WHY.map(([Icon, t, d]) => (
              <div className="why" key={t}>
                <span className="tile">
                  <Icon size={22} aria-hidden="true" />
                </span>
                <div>
                  <h3>{t}</h3>
                  <p>{d}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="cta" aria-labelledby="cta">
        <div className="cta-box">
          <h2 id="cta">Ready to give an old appliance a second life?</h2>
          <p>Create a free account, describe the problem, and see what repair centers near you have to offer.</p>
          <div className="row center">
            <Link to={START} className="button light lg">
              Get Started <ArrowRight size={18} aria-hidden="true" />
            </Link>
            <Link to="/auth" className="button lg" style={{ background: 'transparent', borderColor: '#ffffff88' }}>
              I already have an account
            </Link>
          </div>
        </div>
      </section>
    </>
  )
}

const Banner = ({ eyebrow, title, children }: { eyebrow: string; title: string; children?: ReactNode }) => (
  <div className="page-banner">
    <div className="container">
      <span className="eyebrow">{eyebrow}</span>
      <h1>{title}</h1>
      {children && <p>{children}</p>}
    </div>
  </div>
)

export const Services = () => (
  <>
    <Banner eyebrow="Services" title="Appliances we help you fix, resell or recycle">
      Raise one request and receive quotations from verified centers that cover your PIN code.
    </Banner>
    <section className="section">
      <div className="container">
        <div className="svc-grid">
          {SERVICES.map(([Icon, t, d]) => (
            <Link to={START} className="svc" key={t}>
              <span className="tile">
                <Icon size={26} aria-hidden="true" />
              </span>
              <b>{t}</b>
              <span>{d}</span>
            </Link>
          ))}
        </div>
        <div className="grid" style={{ marginTop: '2rem' }}>
          {[
            ['Guided troubleshooting', 'Safe first checks before you book, with the summary carried into your request.'],
            ['Sell or refurbish', 'Ask verified centers what your old appliance is worth. You decide.'],
            ['Responsible recycling', 'Request a pickup and see the handover to a recycler recorded.'],
            ['Invoices and history', 'Keep quotations, invoices, warranty notes and ratings in one place.'],
          ].map(([t, d]) => (
            <div className="card" key={t}>
              <h3>{t}</h3>
              <p className="muted">{d}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  </>
)

export const HowItWorks = () => (
  <>
    <Banner eyebrow="How it works" title="Six steps, and you choose at every one">
      A requested time is a preference until a center confirms it in a quotation that you select.
    </Banner>
    <section className="section">
      <div className="container">
        <div className="steps-flow">
          {FLOW.map(([Icon, t, d], i) => (
            <div className="flow-card" key={t}>
              <span className="n">{i + 1}</span>
              <Icon className="ico" size={26} aria-hidden="true" />
              <h3>{t}</h3>
              <p>{d}</p>
            </div>
          ))}
        </div>
        <div className="row center" style={{ marginTop: '2rem' }}>
          <Link to={START} className="button lg">
            Get Started
          </Link>
        </div>
      </div>
    </section>
  </>
)

export const About = () => (
  <>
    <Banner eyebrow="About" title="About ReCycleX">
      ReCycleX connects people who have faulty appliances with repair centers, and helps keep usable equipment out of the waste stream.
    </Banner>
    <section className="section">
      <div className="container">
        <div className="why-grid">
          {[
            [Wrench, 'Repair first', 'Fixing is usually better for your wallet and for the planet than replacing.'],
            [Handshake, 'You choose', 'Compare quotations and pick a center. We never assign one for you.'],
            [Recycle, 'Responsible end of life', 'Resale and recycling requests are handled by partner centers, with each step recorded.'],
          ].map(([Icon, t, d]) => {
            const I = Icon as typeof Wrench
            return (
              <div className="why" key={String(t)}>
                <span className="tile">
                  <I size={22} aria-hidden="true" />
                </span>
                <div>
                  <h3>{String(t)}</h3>
                  <p>{String(d)}</p>
                </div>
              </div>
            )
          })}
        </div>
        <p className="info" style={{ marginTop: '1.5rem' }}>
          ReCycleX coordinates services. It does not itself repair appliances or run recycling facilities.
        </p>
      </div>
    </section>
  </>
)

export const Contact = () => (
  <>
    <Banner eyebrow="Contact" title="We are here to help" />
    <section className="section" style={{ paddingTop: '1rem' }}>
      <div className="container" style={{ maxWidth: 760 }}>
        <div className="card">
          <div className="row start" style={{ alignItems: 'flex-start' }}>
            <span className="tile">
              <Mail size={22} aria-hidden="true" />
            </span>
            <div style={{ flex: 1, minWidth: 220 }}>
              <h3>Support</h3>
              <p className="muted">
                A public support channel has not been set up yet. Signed-in customers can raise a complaint from the job page.
              </p>
            </div>
          </div>
        </div>
        <div className="card">
          <div className="row start" style={{ alignItems: 'flex-start' }}>
            <span className="tile">
              <CalendarClock size={22} aria-hidden="true" />
            </span>
            <div style={{ flex: 1, minWidth: 220 }}>
              <h3>Already have a request?</h3>
              <p className="muted">Log in to follow your repair, see your invoice or file a complaint.</p>
              <Link to="/auth" className="button secondary sm">
                Log in
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  </>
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
      <main className="prose">
        <h1>Page not found</h1>
        <p>
          <Link to="/">Go to the home page</Link>
        </p>
      </main>
    )
  return (
    <main className="prose">
      <h1>{page[0]}</h1>
      <p className="warning">Draft. This text has not had legal review. Words in [brackets] are still to be decided.</p>
      {page[1].map((p) => (
        <p key={p}>{p}</p>
      ))}
    </main>
  )
}
