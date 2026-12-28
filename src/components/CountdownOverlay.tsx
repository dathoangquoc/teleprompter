export default function CountdownOverlay({ seconds }: { seconds: number }) {
  return (
    <div className="prompter-countdown" role="status" aria-atomic="true">
      {seconds > 0 && (
        <div className="prompter-countdown-slate">
          <span className="prompter-kicker">Starting in</span>{' '}
          <span className="prompter-countdown-number">{seconds}</span>
        </div>
      )}
    </div>
  );
}
