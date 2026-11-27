import { useId } from 'react'
import { PAYMENT_METHOD_LABELS, PAYMENT_METHODS } from '../labels'
import DateInput from './DateInput'
import Field from './Field'
import type { FieldMessages } from './form-errors'
import type { PaymentFieldValues } from './payment-fields'

/** The payment fields *Registrar pago* and *Marcar como pagado* share: *Medio*, the dates and *Referencia*. */
function PaymentFields({
  values,
  onChange,
  messages,
}: {
  values: PaymentFieldValues
  onChange: (next: PaymentFieldValues) => void
  messages: FieldMessages
}) {
  const ids = useId()
  const set = <K extends keyof PaymentFieldValues>(key: K, value: PaymentFieldValues[K]) =>
    onChange({ ...values, [key]: value })

  return (
    <>
      <fieldset className="field chips-field">
        <legend>Medio</legend>
        <div className="chips" style={{ gap: 6 }}>
          {PAYMENT_METHODS.map((method) => (
            <button
              key={method}
              type="button"
              className={method === values.method ? 'chip selected' : 'chip'}
              style={{ padding: '5px 12px' }}
              aria-pressed={method === values.method}
              onClick={() => set('method', method)}
            >
              {PAYMENT_METHOD_LABELS[method]}
            </button>
          ))}
        </div>
      </fieldset>

      <div className={values.method === 'echeq' ? 'form-row-2' : undefined}>
        <Field id={`${ids}-paid-on`} label="Fecha de pago" error={messages.paidOn}>
          <DateInput id={`${ids}-paid-on`} value={values.paidOn} onChange={(next) => set('paidOn', next)} />
        </Field>

        {values.method === 'echeq' && (
          <Field id={`${ids}-value-date`} label="Fecha de cobro" error={messages.valueDate}>
            <DateInput id={`${ids}-value-date`} value={values.valueDate} onChange={(next) => set('valueDate', next)} />
            <span className="hint">Opcional.</span>
          </Field>
        )}
      </div>

      <Field id={`${ids}-reference`} label="Referencia">
        <input
          id={`${ids}-reference`}
          placeholder="Opcional"
          value={values.reference}
          onChange={(e) => set('reference', e.target.value)}
        />
      </Field>
    </>
  )
}

export default PaymentFields
