import React from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { entityCreationOptions } from "@/lib/entity-kinds";

export function PestanaCreadores() {
  const options = entityCreationOptions();

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 p-4">
      {options.map((option) => {
        const Icon = option.icon;
        const href = option.href || `/crear?createEntity=${option.createEntity || "page"}`;
        
        return (
          <a key={option.key} href={href} className="block group">
            <Card className="h-full hover:shadow-lg transition-shadow">
              <CardHeader className="flex flex-row items-center gap-4">
                <div className="p-2 rounded-lg bg-gray-100 group-hover:bg-gray-200">
                  <Icon className="w-6 h-6" style={{ color: option.accent }} />
                </div>
                <CardTitle className="text-lg">{option.label}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-gray-600">{option.blurb}</p>
                <p className="text-xs text-gray-400 mt-2">{option.hint}</p>
              </CardContent>
            </Card>
          </a>
        );
      })}
    </div>
  );
}
