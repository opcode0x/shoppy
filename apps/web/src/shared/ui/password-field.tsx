"use client";
import { Button } from "./button";
import { Input } from "./input";
import { Label } from "./label";
import { useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";

export function PasswordField({
  label,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <Label htmlFor={props.id ?? props.name}>{label}</Label>
      <div className="relative mt-2">
        <Input
          {...props}
          id={props.id ?? props.name}
          type={visible ? "text" : "password"}
          className="pr-12"
        />
        <Button
          variant="ghost"
          size="icon"
          type="button"
          className="absolute inset-y-0 right-1 my-auto"
          aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
          aria-pressed={visible}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </Button>
      </div>
    </div>
  );
}
