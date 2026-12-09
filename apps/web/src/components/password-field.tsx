"use client";
import { useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";

export function PasswordField({
  label,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <label htmlFor={props.id ?? props.name}>{label}</label>
      <div className="relative mt-2">
        <input
          {...props}
          id={props.id ?? props.name}
          type={visible ? "text" : "password"}
          className="pr-12"
        />
        <button
          type="button"
          className="icon-btn absolute inset-y-0 right-1 my-auto"
          aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
          aria-pressed={visible}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
    </div>
  );
}
