import { Toaster as Sonner, toast } from "sonner";
import { bottomBarFlag } from "@/lib/mountFlag";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  const barAtBottom = bottomBarFlag.useIsRaised();
  return (
    <Sonner
      // A toast at the bottom covered the review ratings; under the header it covers nothing that is pressed.
      {...(barAtBottom && { position: "top-center" as const, offset: 72, mobileOffset: 72 })}
      theme="light"
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg",
          description: "group-[.toast]:text-muted-foreground",
          actionButton: "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
        },
      }}
      {...props}
    />
  );
};

export { Toaster, toast };
