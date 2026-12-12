"use client";

import Link from "next/link";
import Image from "next/image";
import { useVisibleServices } from "@/features/services/service-catalog-provider";
import { cn } from "@/shared/lib/cn";
import { CategoryArt, serviceArtSrc } from "./category-art";

export function ServiceGrid({
  heading = "All services",
  featured = false,
}: {
  heading?: string;
  featured?: boolean;
}) {
  const items = useVisibleServices();
  if (!items.length) return null;
  return (
    <section id="explore" className="bg-white px-4 pb-0 pt-6 md:px-6 md:pb-0 md:pt-9" aria-labelledby="services-heading">
      <div className="mb-5">
        <h2 id="services-heading" className="text-[27px] font-bold leading-none tracking-tight text-[#102b4c] md:text-[36px]">
          {heading === "All services" ? (
            <>
              All <span className="text-[#f97316]">services</span>
            </>
          ) : (
            heading
          )}
        </h2>
        <span className="mt-2 block h-1 w-12 rounded-full bg-[#f97316]" aria-hidden />
      </div>
      <ul
        className={cn(
          "grid gap-3",
          featured
            ? "grid-cols-2 md:grid-cols-4 lg:grid-cols-6"
            : "grid-cols-3 sm:grid-cols-3 lg:grid-cols-4 md:gap-5",
        )}
      >
        {items.map((service, index) => {
          const serviceArt = serviceArtSrc(service.id);
          const hasBakedLabel = Boolean(serviceArt?.startsWith("/services/home/"));
          return (
            <li key={service.id} className="min-w-0">
              <Link
                href={service.href}
                prefetch
                aria-label={service.name}
                className={cn(
                  "group flex h-full flex-col items-center text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f97316] focus-visible:ring-offset-2",
                  serviceArt
                    ? "transition duration-200 hover:-translate-y-1"
                    : "overflow-hidden rounded-[22px] border border-[#e7edf5] bg-white p-2 shadow-[0_8px_24px_-18px_rgba(16,43,76,0.5)] transition duration-200 hover:shadow-[0_16px_30px_-18px_rgba(16,43,76,0.35)] md:rounded-[26px] md:p-3",
                )}
              >
                {serviceArt ? (
                  <>
                    <span
                      className={cn(
                        "mx-auto block w-[55%] overflow-hidden rounded-2xl md:w-[50%]",
                        hasBakedLabel ? "aspect-[100/73]" : "aspect-square",
                      )}
                    >
                      <Image
                        src={serviceArt}
                        alt=""
                        width={1254}
                        height={1254}
                        sizes="(max-width: 639px) 28vw, (max-width: 1023px) 22vw, 18vw"
                        priority={index < 4}
                        draggable={false}
                        className={cn(
                          "h-full w-full",
                          hasBakedLabel ? "object-cover object-top" : "object-contain",
                        )}
                      />
                    </span>
                    <span className="mt-1.5 flex min-h-8 w-full items-center justify-center rounded-full bg-[#f2f6fc] px-1.5 py-1 text-center text-[15px] font-bold leading-tight text-[#102b4c] sm:text-[16px] md:mx-auto md:min-h-10 md:w-[82%] md:text-[17px]">
                      {service.name}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="relative flex h-32 w-full items-center justify-center overflow-hidden rounded-[18px] bg-[radial-gradient(ellipse_at_50%_45%,#fff7ed_0%,#f2f6fc_62%,#ffffff_100%)] sm:h-40 md:h-44 md:rounded-[22px]">
                      <CategoryArt
                        id={service.id}
                        size={200}
                        priority={index < 4}
                        className="h-full w-full scale-[1.35] object-contain transition-transform duration-300 group-hover:scale-[1.42]"
                      />
                    </span>
                    <span className="mt-2 flex min-h-9 w-full items-center justify-center rounded-full bg-[#f2f6fc] px-2 text-[15px] font-bold leading-tight text-[#102b4c] sm:text-[16px] md:min-h-10 md:text-[18px]">
                      {service.name}
                    </span>
                  </>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
