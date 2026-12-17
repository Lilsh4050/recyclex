import { Link } from 'react-router-dom'

const STEPS = [
  ['Tell us the problem', 'Choose your appliance, describe the fault and pick a time that suits you.'],
  ['Compare quotations', 'Verified service centers in your area send their price and visit time.'],
  ['You choose', 'Only the center you select gets your address and phone number.'],
  ['Follow the repair', 'See each step, approve any extra cost and rate the service.'],
]

export default function Landing() {
  return (
    <>
      <header>
        <span className="brand">ReCycleX</span>
        <Link to="/auth" className="button ghost">
          Log in / Sign up
        </Link>
      </header>
      <section className="hero">
        <h1>Repair It. Reuse It. Recycle It.</h1>
        <p>Doorstep appliance repair with quotations you can compare before you commit.</p>
        <Link to="/auth" className="button">
          Book a repair
        </Link>
      </section>
      <main>
        <h2>How it works</h2>
        <div className="grid">
          {STEPS.map(([title, text], i) => (
            <div className="card" key={title}>
              <b>
                {i + 1}. {title}
              </b>
              <p>{text}</p>
            </div>
          ))}
        </div>
      </main>
    </>
  )
}
