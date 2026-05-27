package com.medicore.core.controller;

import com.medicore.core.model.Product;
import com.medicore.core.repository.ProductRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.web.bind.annotation.*;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.TimeUnit;

@RestController
@CrossOrigin(origins = "*")
public class ProductController {

    private final ProductRepository productRepository;
    private final RedisTemplate<String, Object> redisTemplate;

    public ProductController(ProductRepository productRepository, RedisTemplate<String, Object> redisTemplate) {
        this.productRepository = productRepository;
        this.redisTemplate = redisTemplate;
    }

    @GetMapping("/feed")
    public Map<String, Object> getFeed(@RequestParam(defaultValue = "1") int page,
                                       @RequestParam(defaultValue = "8") int limit) {
        String cacheKey = "feed:" + page + ":" + limit;
        
        // Try to get from Redis
        Map<String, Object> cachedData = (Map<String, Object>) redisTemplate.opsForValue().get(cacheKey);
        if (cachedData != null) {
            cachedData.put("source", "redis"); // Explicitly mark it
            return cachedData;
        }

        // Fetch from DB
        Page<Product> productPage = productRepository.findAll(PageRequest.of(page - 1, limit));
        
        Map<String, Object> response = new HashMap<>();
        response.put("items", productPage.getContent());
        response.put("total", productPage.getTotalElements());
        response.put("source", "fresh"); // Will be modified next time it's pulled from Redis
        
        // Cache for 60 seconds
        redisTemplate.opsForValue().set(cacheKey, response, 60, TimeUnit.SECONDS);

        return response;
    }

    @GetMapping("/media/{id}")
    public Product getProduct(@PathVariable String id) {
        String cacheKey = "product:" + id;
        
        Product cachedProduct = (Product) redisTemplate.opsForValue().get(cacheKey);
        if (cachedProduct != null) {
            return cachedProduct;
        }
        
        Optional<Product> productOpt = productRepository.findById(id);
        if (productOpt.isPresent()) {
            Product product = productOpt.get();
            redisTemplate.opsForValue().set(cacheKey, product, 60, TimeUnit.SECONDS);
            return product;
        }
        
        return null;
    }
}
