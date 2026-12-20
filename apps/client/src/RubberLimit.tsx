import { MAX_RUBBER_HANDS } from "@contractplay/core";

export function RubberLimit({ value, onChange }: { value: number | undefined; onChange: (value: number | undefined) => void }) {
  return <label>Maximum hands per rubber
    <select aria-label="Maximum hands per rubber" value={value ?? ""} onChange={event => onChange(Number(event.target.value) || undefined)}>
      <option value="">Unlimited</option>
      {Array.from({ length: MAX_RUBBER_HANDS }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
    </select>
  </label>;
}
