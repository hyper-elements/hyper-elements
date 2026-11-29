/** A Form on a web page: semantic `<form>` with form fields, labels, and submit button. */
import { h, type Html, type Style } from "../jsx";
import { linkParts, type LinkValue } from "../../kinds";
import type { Component } from "./context";
import { stackOf } from "./layout";

const DEFAULT_FIELD_STYLE: Style = {
  boxSizing: "border-box",
  width: "100%",
  padding: { top: 10, right: 10, bottom: 10, left: 10 },
  border: {
    top: { width: 1, style: "solid", color: "#cccccc" },
    right: { width: 1, style: "solid", color: "#cccccc" },
    bottom: { width: 1, style: "solid", color: "#cccccc" },
    left: { width: 1, style: "solid", color: "#cccccc" },
  },
  borderRadius: 4,
  backgroundColor: "#ffffff",
  color: "#000000",
  fontSize: 14,
};

const DEFAULT_LABEL_STYLE: Style = {
  color: "#444444",
  fontSize: 14,
};

const DEFAULT_BUTTON_STYLE: Style = {
  backgroundColor: "#3aaee0",
  color: "#ffffff",
  fontSize: 14,
  fontWeight: 600,
  padding: { top: 10, right: 20, bottom: 10, left: 20 },
  border: "none",
  borderRadius: 4,
  cursor: "pointer",
};

const BUTTON_ALIGN: Record<string, string> = {
  start: "flex-start",
  center: "center",
  end: "flex-end",
  stretch: "stretch",
};

export const Form: Component = ({ node, placement, classes }) => {
  const { props, style } = node;
  const actionVal = props.action as LinkValue | undefined;
  const action = actionVal ? linkParts(actionVal) : undefined;
  const method = ((props.method as string) ?? "GET").toUpperCase();
  const buttonText = (props.buttonText as string) ?? "Submit";
  const fields = (props.fields as Array<Record<string, unknown>>) ?? [];

  const fieldStyle = (props.fieldStyle as Style) ?? {};
  const labelStyle = (props.labelStyle as Style) ?? {};
  const buttonStyleObj = (props.buttonStyle as Record<string, unknown>) ?? {};
  const { hover: buttonHover, alignSelf: rawButtonAlign, ...buttonStyleRest } = buttonStyleObj;
  const buttonAlign = typeof rawButtonAlign === "string" ? BUTTON_ALIGN[rawButtonAlign] ?? rawButtonAlign : buttonStyleRest.width ? undefined : "flex-start";

  const boxedFormStyle: Style = {
    boxSizing: "border-box",
    width: style.width,
    maxWidth: style.maxWidth,
    gap: style.gap,
  };

  const resolvedFieldStyle: Style[] = [DEFAULT_FIELD_STYLE, fieldStyle];
  const resolvedLabelStyle: Style[] = [DEFAULT_LABEL_STYLE, labelStyle];

  const renderField = (field: Record<string, unknown>) => {
    const type = (field.type as string) ?? "text";
    const name = String(field.name ?? "");
    const label = field.label !== undefined ? String(field.label) : "";
    const placeholder = field.placeholder !== undefined ? String(field.placeholder) : undefined;
    const required = Boolean(field.required);
    const showLabel = field.showLabel !== false;
    const value = field.value !== undefined ? String(field.value) : undefined;
    const options = Array.isArray(field.options) ? (field.options as string[]) : [];

    if (type === "hidden") {
      return <input type="hidden" name={name} value={value} />;
    }

    if (type === "checkbox") {
      if (options.length > 0) {
        return (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {showLabel && label ? <span style={resolvedLabelStyle}>{label}</span> : null}
            {options.map((opt) => (
              <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <input type="checkbox" name={name} value={opt} required={required} checked={opt === value} />
                <span style={resolvedLabelStyle}>{opt}</span>
              </label>
            ))}
          </div>
        );
      }
      const isChecked = field.checked === true || value === "true" || value === "checked";
      return (
        <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <input
            type="checkbox"
            name={name}
            value={value && value !== "true" ? value : undefined}
            required={required}
            checked={isChecked}
          />
          {showLabel && label ? <span style={resolvedLabelStyle}>{label}</span> : null}
        </label>
      );
    }

    let inputElement: Html;
    if (type === "textarea") {
      inputElement = (
        <textarea name={name} placeholder={placeholder} required={required} style={resolvedFieldStyle}>
          {value ?? ""}
        </textarea>
      );
    } else if (type === "dropdown") {
      inputElement = (
        <select name={name} required={required} style={resolvedFieldStyle}>
          {placeholder ? (
            <option value="" disabled selected={!value}>
              {placeholder}
            </option>
          ) : null}
          {options.map((opt) => (
            <option value={opt} selected={opt === value}>
              {opt}
            </option>
          ))}
        </select>
      );
    } else {
      const inputType = type === "phone" ? "tel" : type;
      inputElement = (
        <input
          type={inputType}
          name={name}
          placeholder={placeholder}
          required={required}
          value={value}
          style={resolvedFieldStyle}
        />
      );
    }

    if (showLabel && label) {
      return (
        <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <span style={resolvedLabelStyle}>{label}</span>
          {inputElement}
        </label>
      );
    }

    return <div>{inputElement}</div>;
  };

  return (
    <form
      id={node.id}
      class={classes()}
      action={action?.href}
      method={method}
      target={action?.target}
      rel={action?.target === "_blank" ? "noopener noreferrer" : undefined}
      style={[placement, stackOf(node), boxedFormStyle]}
    >
      {fields.map(renderField)}
      <button
        type="submit"
        style={[DEFAULT_BUTTON_STYLE, { alignSelf: buttonAlign }, buttonStyleRest as Style]}
        hover={buttonHover as Style}
      >
        {buttonText}
      </button>
    </form>
  );
};
