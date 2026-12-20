import "./landing.css";
import { ArrowRight, CircleCheck, HandHeart, Heart, Menu, PackageOpen, Play, Plus, Salad, Sprout, Truck, Users, X } from "lucide-react";
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { roles } from "./auth";
import { Brand } from "./ui";

const steps = [
  [PackageOpen, "Share surplus food", "Donors list available food, pickup details and a consumption deadline."],
  [HandHeart, "Match locally", "Verified NGOs find nearby donations and claim the portions they need."],
  [Truck, "Collect and deliver", "An NGO or delivery partner inspects the food and confirms the handover."],
  [CircleCheck, "Confirm distribution", "The receiving NGO records how much food reached the community."],
] as const;
const faq = [
  ["Who can donate food?", "Restaurants, caterers, shops and other food providers can register as donors. An administrator reviews each organization before it can share food."],
  ["How is food checked?", "Donors declare storage conditions, allergens and preparation times. A collector or administrator must physically inspect the food before handover. A safety report pauses the entire batch."],
  ["Can an NGO pick up food directly?", "Yes. The NGO that claimed a donation can arrange self-pickup, or an administrator can assign a verified delivery partner."],
  ["How do I know my organization is verified?", "Sign in and check the organization status in your workspace. It starts as pending and changes when an administrator completes the review."],
];

export default function Landing({ dashboard }: { dashboard?: string }) {
  const menu = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return <div className="landing">
    <header className="site" id="top" onKeyDown={e => { if (e.key === "Escape" && open) { setOpen(false); menu.current?.focus(); } }}>
      <div className="wrap bar">
        <Brand/>
        <nav id="public-nav" aria-label="Main" className={open ? "open" : ""} onClick={() => setOpen(false)}>
          <a href="#top">Home</a><a href="#process">How It Works</a><a href="#join">Who Can Join</a><a href="#faq">FAQs</a>
        </nav>
        <div className="actions">
          {dashboard ? <Link className="btn" to={dashboard}>Dashboard</Link> :
            <><Link className="login" to="/login">Log in</Link><Link className="btn signup" to="/register">Get Started</Link></>}
          <button ref={menu} className="menu" aria-controls="public-nav" aria-label="Main menu" aria-expanded={open} onClick={() => {
            setOpen(!open);
            if (!open) requestAnimationFrame(() => document.querySelector<HTMLAnchorElement>("#public-nav a")?.focus());
          }}>{open ? <X/> : <Menu/>}</button>
        </div>
      </div>
    </header>
    <main id="main">
      <section className="feast" aria-labelledby="rescue-title">
        <img className="feast-photo" src="/kindness.webp" width="1254" height="810" fetchPriority="high" alt="A wooden bowl of roasted vegetables. Share Food, Share Kindness."/>
        <div className="wrap feast-copy">
          <h1 id="rescue-title">Together,<br/>Let’s Reduce<br/><em>Food Waste</em></h1>
          <p className="intro">Connect, Donate, and Make a Difference<br/>— One Meal at a Time.</p>
          <div className="feast-actions">
            <Link className="btn" to={dashboard || "/register?role=DONOR"}>{dashboard ? "My dashboard" : "Donate Food"}</Link>
            <a className="btn secondary" href="#process"><Play aria-hidden="true" fill="currentColor"/> Know More</a>
          </div>
        </div>
      </section>
      <section className="impact wrap" aria-labelledby="impact-title">
        <ul className="highlights">
          <li><Salad aria-hidden="true"/><span>Meals<small>Rescued</small></span></li>
          <li><Users aria-hidden="true"/><span>Food<small>Donors</small></span></li>
          <li><Heart aria-hidden="true"/><span>NGO<small>Partners</small></span></li>
          <li><Sprout aria-hidden="true"/><span>Less<small>Food Waste</small></span></li>
        </ul>
        <h2 id="impact-title">Our Impact</h2>
        <p>Together, we are building a sustainable future</p>
        <div className="impact-photos">
          {Object.entries({meals:"Feed the Hungry", produce:"Reduce Food Waste", community:"Support Communities"}).map(([file,title]) =>
            <figure key={file}><img src={`/${file}.webp`} alt=""/><figcaption>{title}</figcaption></figure>
          )}
        </div>
      </section>
      <section id="process" className="band">
        <div className="wrap section">
          <h2 className="flourish">How it works</h2>
          <ol className="steps">{steps.map(([Icon,title,copy], i) => <li key={title}>
            <div className="step-icon"><Icon size={35} strokeWidth={1.7}/><span>{i+1}</span></div>
            <h3>{title}</h3><p>{copy}</p>
          </li>)}</ol>
        </div>
      </section>
      <section id="join" className="section"><div className="wrap">
        <h2>Who can join</h2>
        <div className="grid gap-5 md:grid-cols-3">{roles.map(({id,label,icon: Icon,description}) =>
          <Link key={id} className="card role" to={dashboard || "/register?role=" + id}>
            <Icon size={29}/><h3>{label} <ArrowRight size={19}/></h3><p>{description}</p>
          </Link>)}</div>
      </div></section>
      <section id="faq" className="section wrap">
        <h2>Frequently asked questions</h2>
        {faq.map(([question,answer]) => <details key={question}><summary>{question} <Plus size={20}/></summary><p>{answer}</p></details>)}
      </section>
    </main>
    <footer className="band"><div className="wrap flex items-center justify-between py-7"><Brand/><a href="#top">Back to top ↑</a></div></footer>
  </div>;
}
