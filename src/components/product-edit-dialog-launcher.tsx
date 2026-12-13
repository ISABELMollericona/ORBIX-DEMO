"use client";

import { useRouter } from "next/navigation";
import { ProductForm } from "@/app/productos/product-form";

export function ProductEditDialogLauncher({
  productId,
  onClose,
}: {
  productId: number;
  onClose: () => void;
}) {
  const router = useRouter();
  return <ProductForm productId={productId} onClose={onClose} onSaved={() => router.refresh()} />;
}
