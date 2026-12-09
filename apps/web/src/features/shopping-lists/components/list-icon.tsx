import {
  List,
  ShoppingBasket,
  ShoppingCart,
  ShoppingBag,
  Leaf,
  Carrot,
  Utensils,
  Coffee,
  Refrigerator,
  House,
  Gift,
  PawPrint,
} from "lucide-react";
import type { ShoppingListIcon } from "@shoppy/shared";
export function ListIcon({
  name,
  size = 22,
}: {
  name?: ShoppingListIcon | null;
  size?: number;
}) {
  const Icon = {
    "list.bullet": List,
    "basket.fill": ShoppingBasket,
    "cart.fill": ShoppingCart,
    "bag.fill": ShoppingBag,
    "leaf.fill": Leaf,
    "carrot.fill": Carrot,
    "fork.knife": Utensils,
    "takeoutbag.and.cup.and.straw.fill": Coffee,
    "refrigerator.fill": Refrigerator,
    "house.fill": House,
    "gift.fill": Gift,
    "pawprint.fill": PawPrint,
  }[name ?? "list.bullet"];
  return <Icon size={size} aria-hidden="true" strokeWidth={1.8} />;
}
