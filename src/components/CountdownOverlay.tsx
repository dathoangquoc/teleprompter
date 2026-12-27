export default function CountdownOverlay({ seconds }: { seconds: number }) {
  return (
    <div className="prompter-countdown" role="status" aria-atomic="true">
      {seconds > 0 && <><span className="prompter-sr-only">Starting in </span>{seconds}</>}
    </div>
  );
}
