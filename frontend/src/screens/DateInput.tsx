import { useRef, useState, type Ref } from 'react'
import { formatDate, isIsoDate, parseDateInput } from '../format'
import { IconCalendar } from '../Icons'

interface Props {
  id: string
  value: string
  onChange: (next: string) => void
  disabled?: boolean
  inputRef?: Ref<HTMLInputElement>
}

interface Draft {
  forValue: string
  text: string
}

/**
 * Date field that always displays and parses Argentine DD/MM/YYYY regardless
 * of the browser's UI locale, while storing canonical YYYY-MM-DD and offering
 * a native calendar picker button.
 */
function DateInput({ id, value, onChange, disabled = false, inputRef }: Props) {
  const pickerRef = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState<Draft | null>(null)

  const displayText =
    draft !== null && draft.forValue === value ? draft.text : isIsoDate(value) ? formatDate(value) : value

  function handleTextChange(raw: string) {
    if (raw.trim() === '') {
      setDraft(null)
      onChange('')
      return
    }
    const parsed = parseDateInput(raw)
    if (parsed !== null) {
      setDraft({ forValue: parsed, text: raw })
      onChange(parsed)
    } else {
      setDraft({ forValue: raw, text: raw })
      onChange(raw)
    }
  }

  function openPicker() {
    const picker = pickerRef.current
    if (!picker || disabled) return
    try {
      if (typeof picker.showPicker === 'function') {
        picker.showPicker()
        return
      }
    } catch {
      // Fallback below when showPicker throws in unsupported browsers.
    }
    picker.focus()
    picker.click()
  }

  return (
    <div className="date-input-wrap">
      <input
        ref={inputRef}
        id={id}
        type="text"
        inputMode="numeric"
        placeholder="dd/mm/aaaa"
        autoComplete="off"
        className="tabular date-text-input"
        value={displayText}
        disabled={disabled}
        onChange={(e) => handleTextChange(e.target.value)}
        onBlur={() => setDraft(null)}
      />
      <button
        type="button"
        className="date-picker-btn"
        aria-label="Abrir calendario"
        disabled={disabled}
        onClick={openPicker}
      >
        <IconCalendar size={18} />
      </button>
      <input
        ref={pickerRef}
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        className="date-native-picker"
        value={isIsoDate(value) ? value : ''}
        disabled={disabled}
        onChange={(e) => {
          setDraft(null)
          onChange(e.target.value)
        }}
      />
    </div>
  )
}

export default DateInput
