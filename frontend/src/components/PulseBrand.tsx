import { motion, useReducedMotion } from 'framer-motion';

export function PulseBrand() {
  const still = useReducedMotion();
  return (
    <span className="pulse-brand" role="img" aria-label="Krikbuzz Pulse">
      <motion.img src="/icon.svg" alt="" className="pulse-emblem"
        initial={still ? false : { rotate: -18, scale: .88 }}
        animate={{ rotate: 0, scale: 1 }} transition={{ duration: .38, ease: 'easeOut' }} />
      <span className="pulse-lettering">
        <img src="/krikbuzz-wordmark.svg" alt="" />
        <span className="pulse-edition" aria-hidden="true"><i />Pulse</span>
      </span>
    </span>
  );
}
