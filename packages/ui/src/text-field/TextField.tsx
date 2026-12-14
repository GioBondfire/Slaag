import { TextInput, type TextInputProps } from "@mantine/core";
import classes from "./TextField.module.css";

export type TextFieldProps = Omit<TextInputProps, "classNames" | "styles" | "size" | "variant" | "radius"> & {
  /** parent: 48 px, 10 px radius. child: 64 px, 16 px radius, 22 px bold (typed answers). */
  register: "child" | "parent";
  /** Always give a visible label. */
  label: string;
};

/** A text field with a visible label; errors say what to do next. Kitchen sink › 03 Form controls. */
export function TextField({ register, ...rest }: TextFieldProps) {
  return (
    <TextInput
      {...rest}
      unstyled
      classNames={{ root: classes.root, label: classes.label, description: classes.description, error: classes.error, input: classes.input }}
      wrapperProps={{ "data-register": register }}
    />
  );
}
