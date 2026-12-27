import { teleprompterFaq, teleprompterFeatures } from './seoContent'
import './seo-info.css'

export default function SeoInfoSection() {
  return (
    <div className="seo-info">
      <section aria-labelledby="setup-features">
        <h2 id="setup-features">Set up your next take</h2>
        <p>A free online teleprompter for reading on a screen or through beam-splitter glass.</p>
        <ul className="seo-info__features" role="list">
          {teleprompterFeatures.map(({ title, description }) => (
            <li key={title}>
              <h3>{title}</h3>
              <p>{description}</p>
            </li>
          ))}
        </ul>
      </section>
      <div className="seo-info__guides">
        <section aria-labelledby="setup-glass">
          <h2 id="setup-glass">Beam-splitter rig</h2>
          <ol>
            <li>Place your phone or tablet under the glass, with the camera behind it.</li>
            <li>Open the prompter and turn on horizontal mirror mode.</li>
            <li>Check that the reflection reads normally from your mark, then adjust the text size and pace.</li>
          </ol>
        </section>
        <section aria-labelledby="setup-remote">
          <h2 id="setup-remote">Two-device setup</h2>
          <ol>
            <li>Open the prompter on the rig and start pairing.</li>
            <li>On your second phone, scan the QR code or open Remote Control and enter the pairing code.</li>
            <li>Start your take from the remote. Pause, change speed, or go back a line from the same screen.</li>
          </ol>
        </section>
      </div>
      <section aria-labelledby="setup-faq">
        <h2 id="setup-faq">Frequently asked questions</h2>
        {teleprompterFaq.map(({ question, answer }) => (
          <details key={question}>
            <summary>{question}</summary>
            <p>{answer}</p>
          </details>
        ))}
      </section>
    </div>
  )
}
