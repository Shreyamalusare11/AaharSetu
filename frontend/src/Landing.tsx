import { ArrowDown, ArrowRight, CircleCheck, HandHeart, Leaf, Menu, PackageOpen, Plus, Truck, X } from "lucide-react";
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
  return <>
    <header className="site" id="top" onKeyDown={e => { if (e.key === "Escape" && open) { setOpen(false); menu.current?.focus(); } }}>
      <div className="wrap bar">
        <Brand/>
        <nav id="public-nav" aria-label="Main" className={open ? "open" : ""} onClick={() => setOpen(false)}>
          <a href="#top">Home</a><a href="#process">How it works</a><a href="#join">Who can join</a><a href="#faq">FAQs</a>
        </nav>
        <div className="actions">
          {dashboard ? <Link className="btn" to={dashboard}>Dashboard</Link> :
            <><Link className="login" to="/login">Log in</Link><Link className="btn signup" to="/register">Get started <ArrowRight/></Link></>}
          <button ref={menu} className="menu" aria-controls="public-nav" aria-label="Main menu" aria-expanded={open} onClick={() => {
            setOpen(!open);
            if (!open) requestAnimationFrame(() => document.querySelector<HTMLAnchorElement>("#public-nav a")?.focus());
          }}>{open ? <X/> : <Menu/>}</button>
        </div>
      </div>
    </header>
    <main id="main">
      <section className="hero wrap">
        <div>
          <p className="tag"><Leaf size={17}/> Food rescue network</p>
          <h1>Rescue food.<br/>Nourish <em>lives.<svg viewBox="0 0 190 18" aria-hidden="true">
            <path fill="#efaa32" d="M2 14Q74 -8 183 6Q193 10 181 11Q89 6 5 18Z"/></svg></em></h1>
          <p className="intro">AaharSetu connects food donors, NGOs and delivery partners to bring surplus food to people who need it.</p>
          <div className="flex flex-wrap gap-3">
            <Link className="btn" to={dashboard || "/register"}>{dashboard ? "My dashboard" : "Join AaharSetu"} <ArrowRight/></Link>
            <a className="btn secondary" href="#process">How it works <ArrowDown/></a>
          </div>
        </div>
        <img className="art" src="/rescue.webp" width="1402" height="1122" fetchPriority="high" alt="A donor hands a crate of fresh produce to a volunteer."/>
      </section>
      <section id="process" className="band">
        <div className="wrap section">
          <h2>How it works</h2>
          <ol className="steps">{steps.map(([Icon,title,copy], i) => <li key={title}>
            <div className="step-icon"><Icon size={35} strokeWidth={1.7}/><span>{i+1}</span></div>
            <h3>{title}</h3><p>{copy}</p>
          </li>)}</ol>
        </div>
      </section>
      <section id="join" className="section wrap">
        <h2>Who can join</h2>
        <div className="grid gap-5 md:grid-cols-3">{roles.map(({id,label,icon: Icon,description}) =>
          <Link key={id} className="card role" to={dashboard || "/register?role=" + id}>
            <Icon size={29}/><h3>{label} <ArrowRight size={19}/></h3><p>{description}</p>
          </Link>)}</div>
      </section>
      <section id="faq" className="section wrap max-w-3xl">
        <h2>Frequently asked questions</h2>
        {faq.map(([question,answer]) => <details key={question}><summary>{question} <Plus size={20}/></summary><p>{answer}</p></details>)}
      </section>
    </main>
    <footer className="band"><div className="wrap flex items-center justify-between py-7"><Brand/><a href="#top">Back to top ↑</a></div></footer>
  </>;
}
