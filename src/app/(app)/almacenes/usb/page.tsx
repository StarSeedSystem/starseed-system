import { Suspense } from "react";
import { ExploradorUsb } from "@/components/almacenes/explorador-usb";

export default function UsbVivaPage() {
  return (
    <Suspense fallback={null}>
      <ExploradorUsb />
    </Suspense>
  );
}
