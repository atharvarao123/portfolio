import styles from "./demos.module.css";

export default function Doorbell() {
  return (
    <svg className={styles.flow} viewBox="0 0 540 220" role="img" aria-labelledby="doorbell-flow">
      <title id="doorbell-flow">
        The ESP32-WROVER triggers the ESP32-CAM over ESP-NOW. The Python host
        exchanges audio with the WROVER and receives one JPEG per second from the camera.
      </title>
      <g fill="none" stroke="#999" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M190 34H350m-7-6 7 6-7 6" />
        <path d="M90 60V94m-6-27 6-7 6 7M450 60V94" />
        <path d="M90 140v36q0 16 16 16h93m-7-6 7 6-7 6" />
        <path d="M450 140v36q0 16-16 16h-93m7-6-7 6 7 6" />
      </g>
      <g fill="currentColor" textAnchor="middle">
        <text x="90" y="41">ESP32-WROVER</text>
        <text x="450" y="41">ESP32-CAM</text>
        <text x="270" y="199">Python host</text>
        <g fill="#aaa" fontSize="0.9em">
          <text x="270" y="23">ESP-NOW</text>
          <text x="90" y="123">Two-way audio</text>
          <text x="450" y="123">1 JPEG / sec</text>
        </g>
      </g>
    </svg>
  );
}
