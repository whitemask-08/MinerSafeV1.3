# MinerSafe Website - Design System Documentation

## 1. COLOR PALETTE

### Primary Colors
- **--bg-base** (#0b0d0a) — Main background, dark charcoal with green undertone
- **--bg-panel** (#12150f) — Panel/card backgrounds, slightly lighter
- **--bg-card** (#161a13) — Card default background
- **--bg-card-hover** (#1b2016) — Card hover state (darker with green tint)
- **--bg-void** (#08090a) — Darkest, used sparingly for depth

### Accent Colors (Safety + Mining Theme)
- **--amber** (#f5c518) — Primary accent, represents mining/warning/safety-amber
  - **--amber-deep** (#caa00f) — Darker amber for depth
  - **--amber-dim** (rgba(245,197,24,0.14)) — Subtle background overlay
  - **--amber-line** (rgba(245,197,24,0.35)) — Border/divider accent
  
- **--safety** (#3ecf6e) — Secondary accent, represents safety/live/active status (vibrant green)
  - **--safety-deep** (#2aa455) — Darker safety green
  - **--safety-dim** (rgba(62,207,110,0.14)) — Subtle background overlay
  - **--safety-line** (rgba(62,207,110,0.35)) — Border/divider

### Neutral Colors (Text & Utility)
- **--ink** (#e8e6dc) — Primary text, warm off-white (NOT pure #fff)
- **--ink-dim** (#a7a698) — Secondary text, muted
- **--ink-faint** (#6f6f63) — Tertiary text, very muted
- **--line** (rgba(232,230,220,0.09)) — Subtle borders
- **--line-strong** (rgba(232,230,220,0.16)) — Stronger borders
- **--danger** (#ef4444) — Error/alert states

### Background Effects (Fixed Position)
Body has two ::before and ::after pseudo-elements:
1. **::before** — Radial gradients (amber @ 8% 0%, safety @ 100% 30%, amber @ 50% 100%) creating ambient glow
2. **::after** — Procedural noise texture (opacity 0.035) for subtle grain

---

## 2. TYPOGRAPHY

### Font Family Stack
```css
Display/Headings: 'Oswald' (Google Fonts)
  - Weight: 400, 500, 600, 700
  - Characteristics: Condensed, uppercase, industrial-stencil vibe
  - Usage: All h1, h2, h3, .h1, .h2, .h3 classes

Body: 'Inter' (Google Fonts)
  - Weight: 300, 400, 500, 600, 700, 800
  - Characteristics: Neutral, highly legible, modern
  - Usage: All paragraph, body text

Technical/Data: 'JetBrains Mono' (Google Fonts)
  - Weight: 400, 500, 600
  - Characteristics: Monospace, technical, precise
  - Usage: .eyebrow, .font-mono, device specs, technical labels, timestamps
```

### Font Sizes (using clamp for responsive)
```css
.h1 {
  font-size: clamp(2.5rem, 6vw, 4.6rem);
  line-height: 1.04;
  letter-spacing: 0.01em;
  text-transform: uppercase;
}

.h2 {
  font-size: clamp(2rem, 3.6vw, 3rem);
  line-height: 1.08;
  letter-spacing: 0.005em;
  text-transform: uppercase;
}

.h3 {
  font-size: 1.3rem;
  letter-spacing: 0.01em;
  text-transform: uppercase;
}

.lead {
  font-size: 1.08rem;
  line-height: 1.75;
  color: --ink-dim;
  max-width: 60ch;
}
```

### Eyebrow Label
```css
.eyebrow {
  font-family: 'JetBrains Mono';
  font-size: 12px;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: --amber;
  display: inline-flex;
  align-items: center;
  gap: 10px;
}

.eyebrow::before {
  content: '';
  width: 7px; height: 7px;
  background: currentColor;
  border-radius: 1px;
  transform: rotate(45deg);
  box-shadow: 0 0 12px currentColor;
  animation: pulseDot 1.8s ease-in-out infinite;
}

.eyebrow.green { color: --safety; }
```

---

## 3. BORDER RADIUS & SPACING

### Radius System
```css
--radius-sm: 8px    /* buttons, small elements */
--radius-md: 14px   /* feature cards, device cards */
--radius-lg: 22px   /* large surface panels, sections */
```

### Spacing System (based on 8px grid, not strictly enforced)
- Section padding: 108px 0 (desktop), 76px 0 (mobile)
- Card padding: 26-36px
- Gap between grid items: 22-28px
- Hero/section margin: 40-60px
- Use `margin: 0 auto` for centering with `.mx-auto`, `.wrap`

### Container Width
```css
.wrap {
  width: min(1180px, 100%);
  margin: 0 auto;
  padding: 0 22px;
}
```

---

## 4. SHADOWS & DEPTH

```css
--shadow-sm: 0 8px 24px rgba(0,0,0,0.45)
--shadow-md: 0 18px 50px rgba(0,0,0,0.55)
--shadow-lg: 0 30px 90px rgba(0,0,0,0.65)
```

Usage:
- Cards default: no shadow
- Cards on hover: `var(--shadow-md)` + translateY(-6px)
- Hero helm frame: `var(--shadow-lg) + inset 0 0 60px rgba(245,197,24,0.06)`

---

## 5. KEY COMPONENTS & STYLING

### Buttons
```css
.btn {
  padding: 14px 26px;
  border-radius: 10px;
  font-weight: 700;
  font-size: 0.92rem;
  letter-spacing: 0.01em;
  border: 1px solid var(--line-strong);
  transition: transform 220ms var(--ease), box-shadow 220ms var(--ease);
}

.btn:hover { transform: translateY(-2px); }

.btn-amber {
  background: var(--amber);
  border-color: var(--amber);
  color: #16140a;
}
.btn-amber:hover {
  box-shadow: 0 12px 32px rgba(245,197,24,0.30);
  background: #ffd23c;
}

.btn-safety {
  background: var(--safety);
  border-color: var(--safety);
  color: #06160a;
}
.btn-safety:hover {
  box-shadow: 0 12px 32px rgba(62,207,110,0.30);
  background: #4fe080;
}

.btn-ghost {
  background: rgba(232,230,220,0.03);
}
.btn-ghost:hover {
  background: rgba(232,230,220,0.07);
  border-color: rgba(232,230,220,0.28);
}
```

### Cards
```css
.feature-card, .device-card, .dev-card {
  padding: 26-30px;
  border-radius: 14px;
  background: var(--bg-card);
  border: 1px solid var(--line);
  transition: transform 260ms var(--ease), border-color 260ms, background 260ms, box-shadow 260ms;
}

.feature-card:hover, .device-card:hover, .dev-card:hover {
  transform: translateY(-6px);
  border-color: var(--amber-line);
  background: var(--bg-card-hover);
  box-shadow: var(--shadow-md);
}
```

### Icon Containers
```css
.feature-ico, .pillar-ico {
  width: 46-50px;
  height: 46-50px;
  border-radius: 12-13px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--safety-dim);
  border: 1px solid var(--safety-line);
  color: var(--safety);
}
```

### Hazard Stripe Divider (Signature Element)
```css
.hazard {
  height: 6px;
  width: 100%;
  background: repeating-linear-gradient(
    135deg,
    var(--amber) 0 18px,
    #0b0d0a 18px 36px
  );
  opacity: 0.9;
}

.hazard.thin {
  height: 3px;
  opacity: 0.55;
}
```

---

## 6. ANIMATIONS & TRANSITIONS

### Easing Function
```css
--ease: cubic-bezier(.16, 1, .3, 1)  /* smooth overshoot easing */
```

### Key Animations

#### Pulse Dot
```css
@keyframes pulseDot {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.35; }
}
/* Duration: 1.8s ease-in-out infinite */
/* Used on .eyebrow::before, .hero-badge .dot */
```

#### Float Y
```css
@keyframes floatY {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-10px); }
}
/* Duration: 4.5-5.5s ease-in-out infinite */
/* Used on .hero-helm-frame, .hero-badge */
```

#### Radar Expand (Signature Animation)
```css
@keyframes radarExpand {
  0% {
    width: 18%;
    height: 18%;
    opacity: 0.85;
    border-color: var(--safety-line);
  }
  70% { opacity: 0.18; }
  100% {
    width: 100%;
    height: 100%;
    opacity: 0;
    border-color: var(--safety-line);
  }
}
/* Duration: 3.2s cubic-bezier(.16, 1, .3, 1) infinite */
/* Staggered delays: 0s, 0.9s, 1.8s */
/* Used on .radar-ring elements (hero section) */
```

#### Signal Travel (Workflow Particles)
```css
@keyframes signalTravel {
  0% { opacity: 0; }
  10% { opacity: 1; }
  90% { opacity: 1; }
  100% { opacity: 0; }
}
/* Duration: variable per path (3-4s linear) */
/* Used on signal particles flowing through workflow paths */
```

#### Scroll Reveal (Intersection Observer)
```css
.reveal {
  opacity: 0;
  transform: translateY(26px);
  transition: opacity 720ms var(--ease), transform 720ms var(--ease);
}

.reveal.is-visible {
  opacity: 1;
  transform: translateY(0);
}

.reveal-stagger > * {
  opacity: 0;
  transform: translateY(22px);
  transition: opacity 640ms var(--ease), transform 640ms var(--ease);
}

.reveal-stagger.is-visible > *:nth-child(1) { transition-delay: 0ms; }
.reveal-stagger.is-visible > *:nth-child(2) { transition-delay: 90ms; }
.reveal-stagger.is-visible > *:nth-child(3) { transition-delay: 180ms; }
.reveal-stagger.is-visible > *:nth-child(4) { transition-delay: 270ms; }
.reveal-stagger.is-visible > *:nth-child(5) { transition-delay: 360ms; }
```

### Navbar Transitions
```css
.nav {
  transition: background 220ms ease, border-color 220ms ease;
}

.nav-links a::after {
  transform: scaleX(0);
  transform-origin: left;
  transition: transform 220ms var(--ease);
}

.nav-links a:hover::after,
.nav-links a.is-active::after {
  transform: scaleX(1);
}
```

### All Button Hovers
```css
transition: transform 220ms var(--ease), 
            box-shadow 220ms var(--ease), 
            border-color 220ms var(--ease), 
            background 220ms var(--ease);
```

---

## 7. LAYOUT PATTERNS

### Hero Section Grid
```css
.hero-grid {
  display: grid;
  gap: 50px;
  align-items: center;
}

@media (min-width: 980px) {
  .hero-grid {
    grid-template-columns: 1.05fr 0.95fr;
    gap: 40px;
  }
}
```

### Feature Grid (Asymmetric)
```css
/* Row 1: 2 columns */
display: grid;
grid-template-columns: 1fr 1fr;
gap: 28px;

/* Row 2: 3 columns asymmetric */
grid-template-columns: 1.1fr 0.9fr 1fr;

/* Row 3: Single wide */
max-width: 600px;
```

### Device Grid
```css
.grid-3 {
  grid-template-columns: 1fr;
}

@media (min-width: 980px) {
  .grid-3 {
    grid-template-columns: repeat(3, 1fr);
  }
}
```

### Responsive Breakpoints
- Mobile: < 680px (default single column)
- Tablet: 680px - 980px (2 columns)
- Desktop: 980px+ (3+ columns)

---

## 8. NAVBAR

### Structure
- Fixed position, top: 0
- Backdrop filter blur(16px) saturate(140%)
- Border bottom: 1px solid var(--line)
- Scroll-triggered class: `.is-scrolled` (background opacity increase)

### Logo/Brand
- Flex with gap: 10px
- Font: Oswald, uppercase, 1.2rem, 700 weight
- Brand mark: 34x34px, gradient amber→amber-deep, border-radius 8px
- Brand sub-text (color: --safety)

### Links
- Desktop: flex gap 30px
- Active indicator: gradient underline (amber→safety) scaleX animation
- Mobile: Burger menu with checkbox toggle

### CTA Buttons
- Desktop: .btn-ghost + .btn-amber side by side
- Mobile: Grid in dropdown with full width

---

## 9. SIGNATURE VISUAL ELEMENTS

### Hero Helm Frame
```css
.hero-helm-frame {
  width: 64%;
  aspect-ratio: 1;
  border-radius: 28px;
  background: linear-gradient(155deg, rgba(245,197,24,0.10), rgba(62,207,110,0.05));
  border: 1px solid var(--amber-line);
  box-shadow: var(--shadow-lg), inset 0 0 60px rgba(245,197,24,0.06);
  animation: floatY 5s ease-in-out infinite;
}

/* Radar rings behind helm */
.radar-ring {
  position: absolute;
  border-radius: 999px;
  border: 1px solid var(--safety-line);
  animation: radarExpand 3.2s var(--ease) infinite;
  opacity: 0;
}
```

### Workflow Canvas
```css
.workflow-canvas {
  aspect-ratio: 16/10;
  border-radius: 14px;
  background: radial-gradient(800px 400px at 50% 40%, rgba(62,207,110,0.08), transparent 70%);
  border: 1px solid var(--safety-line);
}

/* Signal particles animate along SVG paths */
.signal-particle {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--safety);
  box-shadow: 0 0 12px var(--safety);
  animation: signalFlow 4s linear infinite;
}
```

### Developer Avatar
```css
.dev-avatar {
  width: 84px;
  height: 84px;
  border-radius: 16px;
  background: linear-gradient(135deg, var(--amber), var(--amber-deep));
  color: #16140a;
  font-weight: 700;
  font-size: 1.4rem;
  text-transform: uppercase;
}

.dev-avatar.alt {
  background: linear-gradient(135deg, var(--safety), var(--safety-deep));
}

.dev-avatar.alt2 {
  background: linear-gradient(135deg, #8b7dff, #6b63ff);
}
```

---

## 10. JAVASCRIPT INTERACTIVITY

### Navbar Scroll Effect
```javascript
window.addEventListener('scroll', () => {
  if (window.scrollY > 60) {
    nav.classList.add('is-scrolled');
  } else {
    nav.classList.remove('is-scrolled');
  }
});
```

### Active Link Tracking
```javascript
function updateActiveLink() {
  const scrollPos = window.scrollY + 100;
  navLinks.forEach(link => {
    const id = link.getAttribute('href').substring(1);
    const section = document.getElementById(id);
    if (section) {
      const sectionTop = section.offsetTop;
      const sectionBottom = sectionTop + section.offsetHeight;
      if (scrollPos >= sectionTop && scrollPos < sectionBottom) {
        navLinks.forEach(l => l.classList.remove('is-active'));
        link.classList.add('is-active');
      }
    }
  });
}
```

### Intersection Observer (Scroll Reveal)
```javascript
const revealOptions = {
  threshold: 0.15,
  rootMargin: '0px 0px -100px 0px'
};

const revealOnScroll = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.classList.add('is-visible');
    }
  });
}, revealOptions);

revealElements.forEach(el => revealOnScroll.observe(el));
```

### Signal Particles Animation (RequestAnimationFrame)
```javascript
function createSignalParticles() {
  const paths = [
    {x1: 140, y1: 250, x2: 340, y2: 250},
    {x1: 340, y1: 250, x2: 540, y2: 250},
    {x1: 540, y1: 250, x2: 740, y2: 250}
  ];
  
  paths.forEach((path, idx) => {
    for (let i = 0; i < 3; i++) {
      const particle = createSVGCircle();
      const duration = 3000 + (idx * 1000);
      const delay = i * (duration / 3);
      
      let startTime = Date.now() + delay;
      function animate() {
        const elapsed = (Date.now() - startTime) % duration;
        const progress = elapsed / duration;
        const x = path.x1 + (path.x2 - path.x1) * progress;
        const y = path.y1 + (path.y2 - path.y1) * progress;
        particle.setAttribute('cx', x);
        particle.setAttribute('cy', y);
        requestAnimationFrame(animate);
      }
      animate();
    }
  });
}
```

### Mobile Menu Toggle
```javascript
#nav-toggle { position: absolute; opacity: 0; pointer-events: none; }
#nav-toggle:checked ~ .nav-mobile { max-height: 420px; }
#nav-toggle:checked ~ .nav-inner .nav-burger-lines span {
  /* animate to X shape */
}
```

---

## 11. RESPONSIVE DESIGN

### Mobile-First Approach
- Default: single column, full width
- Max width container: min(1180px, 100%)
- Padding: 0 22px on all breakpoints
- Section padding: 108px 0 (desktop), 76px 0 (mobile)

### Key Breakpoints
```css
@media (max-width: 720px) {
  .section { padding: 76px 0; }
  .nav-links { display: none; }
  .nav-burger { display: inline-flex; }
  .grid-2, .grid-3, .grid-4 { grid-template-columns: 1fr; }
}

@media (min-width: 680px) {
  .grid-4 { grid-template-columns: repeat(2, 1fr); }
}

@media (min-width: 980px) {
  .grid-2 { grid-template-columns: repeat(2, 1fr); }
  .grid-3 { grid-template-columns: repeat(3, 1fr); }
  .grid-4 { grid-template-columns: repeat(4, 1fr); }
  .nav-links { display: flex; }
  .nav-burger { display: none; }
}
```

### Responsive Images
```css
img { max-width: 100%; display: block; }
```

---

## 12. ACCESSIBILITY & PERFORMANCE

### Focus States
```css
:focus-visible {
  outline: 2px solid var(--amber);
  outline-offset: 3px;
  border-radius: 4px;
}
```

### Reduced Motion
```css
@media (prefers-reduced-motion: reduce) {
  * {
    animation-duration: 0.001ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.001ms !important;
    scroll-behavior: auto !important;
  }
}
```

### Text Selection
```css
::selection {
  background: var(--amber);
  color: #0b0d0a;
}
```

### Font Loading Strategy
- Google Fonts preconnect + preload
- Font weights: minimal set (3-4 weights per font)
- System font fallback available

### Performance
- Single HTML file (no external resources except fonts)
- Inline SVGs (no image requests)
- CSS custom properties for theme flexibility
- RequestAnimationFrame for smooth animations
- Passive event listeners implicitly via CSS

---

## 13. SVG ICONS SPECIFICATIONS

All SVG icons follow pattern:
```html
<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2">
  <!-- path data -->
</svg>
```

### Properties
- **viewBox**: "0 0 24 24" (standard 24x24 grid)
- **fill**: "currentColor" (inherit from parent text color)
- **stroke**: "currentColor" (for outline icons)
- **stroke-width**: 2 (for outline icons)
- **stroke-linecap**: "round" (for outline icons)
- **stroke-linejoin**: "round" (for outline icons)

### Icon Locations
1. **Navbar brand mark** — 20x20 lock/shield icon
2. **Hero CTA button** — 18x18 lock icon (fill)
3. **Feature icons** — 24x24 in feature-ico container (inherit --safety color)
4. **Pillar icons** — 24x24 in pillar-ico container
5. **Workflow nodes** — 40x40 in workflow-node
6. **Contact links** — 20x20 WhatsApp + Email icons
7. **Dashboard section** — 20x20 chart/analytics icon
8. **Footer** — 12x12 shield icon

All icons color inherit from parent via `color: currentColor` or `fill/stroke: currentColor`

---

## 14. IMPLEMENTATION CHECKLIST FOR DEVELOPERS

When continuing/modifying this project:

- [ ] Keep dark theme (--bg-base #0b0d0a) — no light mode switch
- [ ] Maintain Oswald + Inter + JetBrains Mono font stack
- [ ] Use --ease cubic-bezier(.16, 1, .3, 1) for all transitions
- [ ] Colors: always use CSS custom properties (--amber, --safety, etc.)
- [ ] Button hover: +2px translateY, box-shadow from --shadow-md
- [ ] Card hover: +6px translateY, border → --amber-line, box-shadow → --shadow-md
- [ ] All headings: text-transform uppercase (inherits from Oswald)
- [ ] Responsive: mobile-first, breakpoints at 680px & 980px
- [ ] Animations: use requestAnimationFrame for particle effects, CSS keyframes for standard animations
- [ ] SVG icons: always use stroke-width 2, viewBox 24x24, stroke-linecap/linejoin round
- [ ] Navbar: fixed top, backdrop-filter blur(16px), scroll-triggered .is-scrolled class
- [ ] Hero section: signature radar pulse + floating helm frame required
- [ ] Workflow: signal particles animate along SVG paths, not static
- [ ] All text inputs/buttons: maintain focus-visible outline (amber)
- [ ] Reduce motion: @media (prefers-reduced-motion) support enabled
- [ ] No external image dependencies (use SVG/placeholder SVG)
- [ ] Local-first philosophy: no cloud-dependent copy/messaging

---

## 15. FUTURE ENHANCEMENT POINTS

Untuk developer lanjutan bisa:
1. **Dashboard integration** — localhost:3000 login flow (sudah ada link)
2. **Foto perangkat upload** — replace device-media SVG dengan actual images
3. **Developer member completion** — update member 4 & 5 dengan actual data/photos
4. **Dark/Light mode toggle** (optional, caution: breaks current aesthetic)
5. **Form handling** — collaboration section could have intake form
6. **Analytics integration** — track user behavior, scroll depth
7. **Multilingual** — copy already Indonesian-forward, add EN variant
8. **Progressive Web App** — add service worker, manifest
9. **CMS integration** — make content editable without code
10. **Video embed** — product demo atau case study video sections

---

## 16. FILE STRUCTURE

```
minersafe.html
├── <head>
│   ├── Meta tags
│   ├── Google Fonts preconnect
│   └── <style> (All CSS inline)
│
└── <body>
    ├── <nav> (Fixed navbar)
    ├── <section id="home"> (Hero)
    ├── <div class="hazard"> (Divider)
    ├── <section id="about"> (About)
    ├── <div class="hazard thin">
    ├── <section id="features"> (Features asymmetric grid)
    ├── <div class="hazard thin">
    ├── <section id="devices"> (Device cards 3-column)
    ├── <div class="hazard thin">
    ├── <section id="workflow"> (Workflow SVG canvas)
    ├── <div class="hazard">
    ├── <section> (Dashboard preview)
    ├── <div class="hazard">
    ├── <section id="team"> (Developer cards 4-column)
    ├── <div class="hazard thin">
    ├── <section id="collab"> (Collaboration CTA)
    ├── <footer> (Footer)
    └── <script> (All JS inline)
```

---

**Total: 1758 lines, single HTML file, zero external dependencies except Google Fonts.**

Document version: 1.0  
Last updated: June 2026  
For inquiries: adlyabsyari2008@gmail.com / +62 896 8690 7062
